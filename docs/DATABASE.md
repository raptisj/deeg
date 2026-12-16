# Database specification

PostgreSQL with Drizzle ORM. Better Auth CLI generates its schema using the installed Drizzle adapter; do not manually define replacement auth tables. The four core tables are `user`, `session`, `account`, `verification`. Match actual generated ID types and names. Drizzle Kit generates migrations. The [migration runner](database-migrations.md) applies them with Drizzle ORM. No plugin additions without review.

## Application schema (11 application tables and 4 auth tables)

All application IDs UUID; timestamps timestamptz UTC; user foreign keys use exact generated auth ID type. Columns below are logical contracts; refine SQL types/indexes during Phase 2.

| Table | Columns and constraints |
|---|---|
| albums | id PK, musicbrainz_release_group_id unique not null, title, artist_credit, first_release_date nullable (preserve partial date precision), metadata jsonb, provenance jsonb, artwork_source, artwork_url, artwork_status, artwork_checked_at, fetched_at, created_at, updated_at |
| album_insights | id PK, user_id FK, album_id FK, revision UUID, personal JSONB nullable, summary, context nullable, genres/subgenres/moods/instrumentation/characteristics jsonb arrays, provider, model, prompt_version, created_at; unique user/album/provider/model/prompt version; select current valid version deterministically |
| tags | id UUID PK, category and normalized name unique together |
| tag_aliases | category and alias unique together, category and tag_id reference the canonical tag |
| insight_tags | insight_id FK with cascade, tag_id FK, source (ai or personal), field, position. Unique per insight, source, field and tag |
| album_links | id PK, album_id FK, platform enum, url, link_type (direct/search), source, updated_at; unique album/platform |
| scans | id PK, user_id FK, album_id nullable FK until verified, status, candidates jsonb nullable, error_code nullable, idempotency_key, created_at, updated_at, scanned_at nullable; unique user/idempotency_key |
| bookmarks | id PK, user_id FK, album_id FK, saved_at; unique user/album |
| ai_credentials | id PK, user_id FK, provider, ciphertext, nonce, auth_tag, key_version, created_at, updated_at; unique user/provider |
| ai_usage | id PK, user_id FK, scan_id nullable FK, detached_quota_id nullable UUID, request_id unique, provider, model, billing_mode, operation, status, input/output token counts nullable, estimated_cost nullable numeric, currency, created_at; reserve hosted quota atomically before provider call |
| user_settings | user_id PK/FK, preferred_provider, billing_mode, updated_at |

## Rules

- Scan statuses: pending, identifying, verifying, needs_confirmation, enriching, completed, failed. Verified album may remain attached when enrichment fails. Only confirmed scans appear in normal history; show incomplete enrichment explicitly. Multiple attempts/scan events allowed, retries of the same request are idempotent.
- Index scans on user/scanned_at/id, bookmarks on user/saved_at/id, usage on user/billing_mode/created_at/status, insights on album/created_at. Enforce valid enums, nonnegative counters and FK constraints.
- User deletion removes personal history, bookmarks, settings and credentials; usage retention/anonymization policy needs approval. Shared album metadata may remain subject to license. Removing a scan never removes bookmarks. Album deletion/reconciliation must not silently erase personal records.
- Never store image bytes, plaintext keys or secrets in JSON fields. Persist minimal candidate data for confirmation and expire abandoned attempts according to an approved policy.
- Use transactions for quota reservations, state transitions and uniqueness races; do not hold transaction open across provider calls. Prevent duplicate enrichment with concurrency coordination and recheck cache.

## Migrations

Generate auth schema using version-appropriate official CLI; review output. Generate and review Drizzle migrations, test on clean database and upgrade fixture, apply via explicit migration script. Never use destructive schema push in production. Back up before risky changes.

## Phase 2 migration workflow

Run `pnpm db:migrate` explicitly with the intended `DATABASE_URL`. The local runner loads missing environment variables from `.env.local`. No database is required during a Next.js build.

- `0000_auth.sql` creates the four core tables. The pinned [Better Auth CLI](https://www.better-auth.com/docs/concepts/cli) uses the PostgreSQL Drizzle adapter in `scripts/auth-schema.ts`. Run `pnpm auth:generate` only when regenerating `src/db/schema/auth.ts`, then review the diff. Keep its model options aligned with runtime configuration.
- `0001_application.sql` adds the eight application tables, constraints and indexes. User references are text, application record IDs are UUIDs, and application timestamps use time zones. Nullable provider and billing preferences express an unset choice.
- After editing schema modules, run `pnpm db:generate --name descriptive_name`, review the SQL and snapshots, then test on isolated databases. Use `pnpm exec drizzle-kit check` to check migration metadata.

The composite usage-to-scan reference enforces matching owners. Scan deletion detaches usage references within the same transaction. The usage-to-user reference blocks deletion while usage rows exist pending approval of a retention or anonymization policy. Phase 3 adds usage accounting and credential management. Account deletion policy remains pending.

## Phase 3 migration

`0002_hosted_reservation.sql` adds nullable `ai_usage.reserved_cost` with a positive finite amount check. The table count stays at 12. Existing usage remains intact. Hosted calls reserve a decimal USD amount before dispatch. The separate `estimated_cost` stays null when pricing is unknown. A legacy hosted row missing both amounts blocks further reservations for its UTC day as a precaution. See [accounting](AI.md#phase-3-accounting).

## Phase 5 scan state

The existing `scans` table holds the current stage, safe failure code, album reference and confirmation timestamp. The candidate JSON contains a revision UUID and the stage-specific retry information, including limited recognition hints, catalog choices or a selected identity. The endpoint never returns the recognition hints. Completed scans keep the verified selection and stable album ID.

The owner and idempotency key uniquely identify the initial submission. Each transition checks the owner, scan ID, prior status and revision in one conditional update. Concurrent requests cannot both claim the same revision. Remote work runs outside transactions. Retries reuse the scan ID but use a fresh AI request ID only when identification runs again. A new intentional scan of the same album uses a new idempotency key.

## Phase 6 migration

`0003_account_insights.sql` replaces the global insight uniqueness constraint with one covering account, album, provider, model and prompt version. The new user foreign key cascades on account deletion. Existing rows have a null owner and remain inaccessible. No user is inferred from historical scans. New application writes always set the session owner.

The service selects the latest completed scan by confirmation time and UUID. It uses that scan for usage accounting without changing its state. Invalid cached content is ignored and can be replaced by a valid generation. The migration keeps all 12 tables and leaves verification, authentication and usage data unchanged.

## Phase 7 migration

`0004_detached_quota.sql` adds a nullable UUID to `ai_usage`. Existing rows need no backfill. Deletion locks the owned completed scan, detaches its usage rows and deletes the scan in one transaction. Each hosted UTC day for that scan gets a separate random accounting UUID. The original scan ID is cleared on both hosted and BYOK rows. Usage, reservations and costs remain available for reconciliation.

History and bookmarks use the existing owner and timestamp indexes with UUID tie-breaking. Pagination preserves microseconds. Bookmark creation locks the completed scan against deletion and relies on the unique account/album constraint to resolve concurrent saves.


## Album artwork

Migration `0005_album_artwork` initializes all albums to `unknown` without fetching artwork. The check constraint limits available URLs to the album’s canonical Cover Art Archive thumbnail. Missing artwork keeps only source and check time. Unknown and suppressed records contain no artwork details. Metadata refreshes preserve this independent [artwork state](METADATA.md#optional-album-artwork).

## Shared tags and private edits

Migration `0006_shared_tags` seeds spelling aliases and indexes existing owned interpretations. A PostgreSQL trigger maintains assignments transactionally when an interpretation or personal version is written. Identity is scoped by category. Genres and subgenres share one dictionary category and retain separate display fields. Labels use NFC normalization, lowercase and collapsed spaces. Duplicate IDs in a group retain their first position. To add aliases, use a reviewed migration and reindex affected assignments.

Each assignment inherits ownership from its interpretation. The original arrays, summary, context and generation details remain in place. The optional personal JSON holds the complete edited version, scoped to this account, album, provider, model and prompt version. A fresh revision UUID protects each write against stale updates. Restore clears the personal version and its assignments. Dictionary names can persist without assignments and are never listed globally to users.
