# Database model

See the [application schema](../src/db/schema/app.ts) for columns, constraints and indexes. For operational steps, use the [migration guide](guides/database-migrations.md) or [read-only production queries](guides/production-queries.md).

## Shared catalog

- Migration 0010 adds optional phone, email and verification time plus an update timestamp to shops. Existing branches begin unverified. `shop_links` stores a URL and verification date per branch and platform. Management preserves branch UUIDs and slugs.

- Migration 0009 adds `shops` with a stable UUID and unique slug per physical branch, plus nullable `scans.shop_id`. Existing scans stay unassigned. Mark closed branches inactive to preserve history. The picker derives recency from the signed-in account’s completed scans.

- `albums` stores one record per MusicBrainz release group. Metadata refreshes preserve artwork state. `album_links` allows one link per album and platform.
- Migration 0008 adds one `album_metadata_snapshots` row per enriched album, with reference IDs, a versioned display projection, generation token and freshness state. `album_credits` and `album_works` store scoped relationships indexed by artist and work. A successful refresh replaces all three atomically. No private membership or personal edits enter these tables.
- `tags` and `tag_aliases` identify names within each category. Genres and subgenres share a dictionary but retain separate display fields.

## Private library

Migration 0011 adds nullable `scans.captured_at` without backfilling existing rows. The partial `scan_timeline` index orders completed rows by user, `coalesce(captured_at, scanned_at)` and scan ID. Server timestamps still record creation and confirmation.

- `scans` allows repeat visits to an album. An account and idempotency key identify one submission. Each transition checks the previous status and revision so concurrent retries cannot both advance the scan.
- `library_items` allows one entry per account and album. Status is `want` or `have`. Migration 0007 preserves existing IDs and save dates, defaults previous bookmarks to `want` and keeps a writable `bookmarks` view for the previous server during rollout. It initializes `updated_at` at migration time for existing rows. History and library cursors preserve microsecond timestamps and use record IDs to break ties.
- `album_insights` stores one interpretation per account, album, provider, model and prompt version. Legacy rows without an owner remain inaccessible.
- Personal edits preserve the original interpretation. Revision checks reject stale edits. A database trigger updates `insight_tags` for both versions. Restoring the original clears personal edits and their tag assignments.

## Settings and usage

- `user_settings` holds the account’s provider and billing choice. `ai_credentials` allows one key per account and provider.
- Each `ai_usage` request ID is unique. A linked scan must belong to the same account. Deleting a scan detaches usage in the same transaction, preserving hosted quota through a separate ID per scan and UTC day.
- Usage records block account deletion until a retention or anonymization policy is implemented.
