# Database model

See the [application schema](../src/db/schema/app.ts) for columns, constraints and indexes. For operational steps, use the [migration guide](guides/database-migrations.md) or [read-only production queries](guides/production-queries.md).

## Shared catalog

- Migration 0017 adds nullable WGS84 latitude and longitude, location source and location verification time to shops. Existing branches start without coordinates. PostgreSQL requires all four fields together, valid ranges, a pair other than (0, 0) and a source of `openstreetmap`, `official_website` or `manual`. Migration 0018 extends the same check to allow `overture` without changing existing points. Location corrections update the database verification time and row modification time independently of listing and link verification.
- Migration 0010 adds optional phone, email and verification time plus an update timestamp to shops. Existing branches begin unverified. `shop_links` stores a URL and verification date per branch and platform. Management preserves branch UUIDs and slugs.

- Migration 0009 adds `shops` with a stable UUID and unique slug per physical branch, plus nullable `scans.shop_id`. Existing scans stay unassigned. Mark closed branches inactive to preserve history. The picker derives recency from the signed-in account’s completed scans.

- Migration 0015 adds `album_search_results`, keyed by a SHA-256 digest of the normalized artist and title pair. Each row stores up to ten ordered MusicBrainz candidates and a retrieval timestamp. It contains no account IDs, selections or photos. Existing albums alone cannot reconstruct a complete result list, so searches populate it on demand.
- `albums` stores one record per MusicBrainz release group. Metadata refreshes preserve artwork state. `album_links` allows one link per album and platform.
- Migration 0008 adds one `album_metadata_snapshots` row per enriched album, with reference IDs, a versioned display projection, generation token and freshness state. `album_credits` and `album_works` store scoped relationships indexed by artist and work. A successful refresh replaces all three atomically. No private membership or personal edits enter these tables.
- `tags` and `tag_aliases` identify names within each category. Genres and subgenres share a dictionary but retain separate display fields.

Migration 0012 stages the [controlled vocabulary](guides/vocabulary.md). A non-null `tags.vocabulary_key` identifies membership within a category. `vocabulary_label`, `provenance` and `active` describe the reviewed entry independently of its legacy name. Free-form inserts default to inactive with no membership. `vocabulary_aliases` references the category and stable key and stores the normalized alias, kind, provenance and active flag. The legacy index trigger still uses `tag_aliases`. Search reads active `vocabulary_aliases` and canonical labels from `tags`. The API uses the local `tags.id` UUID for selections. A transactional membership check locks selected rows and verifies their category before merging canonical labels into the personal JSON. No user-supplied label becomes a new dictionary entry. `vocabulary_versions` records each applied version, manifest digest and timestamp. Seeding leaves `insight_tags` and all original and personal payloads unchanged.

## Private library

Migration 0016 makes the unique release-group ID nullable. A check requires either a shared identity or a provisional owner with a scheduled verification time and no artwork. Provisional confirmations create an album and complete the original scan in one transaction. A verification claim in the private metadata prevents a stale response from overwriting an edit. Linking moves the owner’s encounters, Library item and insights to the verified album. Conflicting Library statuses or personal interpretations keep the albums separate. Operator reports reading album titles now include private corrections and must stay private.

Migration 0013 creates `insight_vocabulary` with one derived row per owned interpretation processed by the [backfill CLI](guides/vocabulary.md#backfill-saved-interpretations). The key references `album_insights.id` and cascades on deletion. The row stores the source revision, vocabulary version, two ordered sets of canonical key arrays (AI and optional personal) and inferred genre override state. All fields are private to the source owner. The new trigger discards the derived row when ownership, revision, tags or personal content are updated. The application uses a projection only when the revision and latest synchronized vocabulary version match. Sound comparison uses the active personal or AI key arrays and checks active membership by category. Missing, malformed and stale projections fall back to resolving the full saved labels at read time. This does not write mappings or make an existing interpretation appear absent. The [Phase 5 release](guides/vocabulary.md#phase-5-rollout) requires no new migration.

Migration 0011 adds nullable `scans.captured_at` without backfilling existing rows. The partial `scan_timeline` index orders completed rows by user, `coalesce(captured_at, scanned_at)` and scan ID. Server timestamps still record creation and confirmation.

- A verified standalone search uses a completed `scans` row with `candidates.source` set to `catalogue`, a server confirmation time and a namespaced idempotency key scoped to the verification and release group. No search text is stored in this row. It supports insight generation and becomes part of a dig only when assigned a shop. Adding a shop to a Library-only album creates one such entry at the original save time.
- `scans` allows repeat visits to an album. An account and idempotency key identify one submission. Each transition checks the previous status and revision so concurrent retries cannot both advance the scan.
- `library_items` allows one entry per account and album. Status is `want` or `have`. Migration 0007 preserves existing IDs and save dates, defaults previous bookmarks to `want` and keeps a writable `bookmarks` view for the previous server during rollout. It initializes `updated_at` at migration time for existing rows. History and library cursors preserve microsecond timestamps and use record IDs to break ties.
- `album_insights` stores one interpretation per account, album, provider, model and prompt version. Legacy rows without an owner remain inaccessible.
- Personal edits preserve the original interpretation. Revision checks reject stale edits. A database trigger updates `insight_tags` for both versions. Restoring the original clears personal edits and their tag assignments.

## Settings and usage

- `user_settings` holds the account’s provider and billing choice. `ai_credentials` allows one key per account and provider.
- Each `ai_usage` request ID is unique. A linked discovery must belong to the same account. Hosted generation for a Library-only album uses the owned Library item UUID as its detached quota ID. An explicit shop assignment transfers these reservations to the resulting History entry. Deleting a scan detaches usage in the same transaction, preserving hosted quota through a separate ID per scan and UTC day.
- Usage records block account deletion until a retention or anonymization policy is implemented.

## Release-group genre evidence

Migration 0014 adds shared `album_genres` rows keyed by album and genre MBID with support, source and retrieval time. Album deletion cascades. Unknown MBIDs can be retained without creating dictionary tags. A non-null `albums.genres_fetched_at` with no rows records a valid empty result. A null timestamp means no successful snapshot. The nullable private `album_insights.genre_override` distinguishes explicit choices from automatic classification. For older edits, use the same-revision backfill decision or compare both stored sections. See [genre resolution](METADATA.md#release-group-genres).
