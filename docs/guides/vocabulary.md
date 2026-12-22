# Controlled vocabulary operations

Run commands from the repository root using the tested release. Check each environment independently. A successful test run uses disposable databases and leaves the development database unchanged.

- [Local workflow](#local-workflow) uses Compose and `.env.local`.
- [Production procedure](#production-procedure) uses the operator Mac and the production Keychain account.
- [Phase 7 verification and recovery](#phase-7-verification-and-recovery) covers release gates, staging and rollback.
- [Phase 6 rollout](#phase-6-rollout) covers provider measurements, the editor and production checks.
- [Phase 5 rollout](#phase-5-rollout) covers compatibility checks for previously saved interpretations.
- [Phase 4 rollout](#phase-4-rollout) covers checking community genres after database setup.

## Decide what to run

| Step | What it changes | When to run the write |
| --- | --- | --- |
| Migrate | Database schema and migration history | Reviewed migrations are pending |
| Seed | Shared dictionary, aliases and version history | Status reports expected changes with zero conflicts |
| Backfill | Derived mappings for saved AI and personal interpretations | Dry run reports pending records and zero invalid records |
| Verify genres | Ordinary uncached MusicBrainz lookups save community evidence automatically | No separate command |

The migration runner applies **all pending files** in order. This release includes `0012_vocabulary` for the dictionary, `0013_insight_vocabulary` for derived mappings and `0014_album_genres` for community evidence and personal overrides. A database through 0013 needs only 0014. A database through 0012 needs both 0013 and 0014. Review the entire list before applying it.

**Example for the 0.2.0 rollout.** Local status showing 0.1.0 needs a seed. The reported differences were 14 moods, 20 characteristics and 104 aliases, with no conflicts. Check the local backfill afterward. Production showing 0.2.0 and “Already synchronized.” can skip seeding. If production was already backfilled, 0014 alone requires no repeat backfill. Use the dry run to check for subsequent edits.

These database commands never call MusicBrainz or an AI provider. Seeding leaves saved interpretations intact. Backfilling preserves originals and does not fetch community assignments.

### Expected results for this release

| Check | Expected result |
| --- | --- |
| Migration status | 15 applied, 0 pending |
| Vocabulary status | Current version 0.2.0 and “Already synchronized.” |
| Dictionary | 2,232 genres, 120 moods, 200 characteristics and 180 instruments, totaling 2,732 tags and 1,196 aliases |
| Manifest SHA-256 | `463ca9966d9fc48a6d189326a8c03bd8a381a35e4d416f5e70c83334c8496de0` |
| Backfill dry run on a stable database | `pending: 0` and `invalid: 0` |

The target printed by validation describes the checkout. **Current version** describes the selected database. “Already synchronized.” covers the dictionary only. Check migration status and backfill separately.

## Local workflow

Start with [local setup](../../README.md#local-development). Exported variables take precedence over `.env.local`. [Verify the target](../SETUP.md#check-the-database-target) before migrating. Local vocabulary commands require user and database `deeg` at `127.0.0.1:5433` without connection options. The test runner can also address disposable test databases.

### 1. Check and migrate locally

```sh
docker compose --env-file .env.local up -d --wait db
pnpm vocabulary:validate
pnpm db:migrate:status
```

Validation works offline. If the pending list matches the release, apply it and verify zero pending. Skip this block if already current.

```sh
pnpm db:migrate
pnpm db:migrate:status
```

### 2. Check and synchronize the local dictionary

```sh
pnpm vocabulary:status
pnpm vocabulary:seed --dry-run
```

Status and seed dry run are equivalent read-only previews. On an upgrade, optionally run [`pnpm vocabulary:compare`](#compare-a-candidate-before-seeding) before seeding. Skip comparison for an empty dictionary. Review the [report](#read-the-report) and stop on conflicts or unexplained changes. If already synchronized, proceed to step 3.

```sh
pnpm vocabulary:seed
pnpm vocabulary:status
```

### 3. Check and backfill local interpretations

After synchronization, optionally run [`pnpm vocabulary:diagnose`](#diagnose-coverage-without-writing) to inspect coverage. Check the backfill separately.

```sh
pnpm vocabulary:backfill --dry-run
```

If invalid records appear, investigate before writing. If pending is zero, skip the write. Otherwise run both commands and verify the [expected results](#expected-results-for-this-release).

```sh
pnpm vocabulary:backfill
pnpm vocabulary:backfill --dry-run
```

## Production procedure

Use the tested checkout on the operator Mac. Follow the [production migration checklist](database-migrations.md#manual-production-execution) for backup readiness, the direct host and CA, temporary network access and release coordination. Production vocabulary commands use the same verified TLS connection and `deeg_migrator` Keychain item as migrations. They ignore local database URLs. Remove temporary network access when finished, including on failure.

### 1. Check and migrate production

```sh
pnpm vocabulary:validate
pnpm db:migrate:prod:status
```

Verify the hostname, database `deeg`, role `deeg_migrator` and every pending filename. If 0012 is already applied, you can also check `pnpm vocabulary:prod:status` before migrating. Skip the migration write if zero pending. Otherwise, confirm with `migrate deeg` only if the repeated list matches.

```sh
pnpm db:migrate:prod
pnpm db:migrate:prod:status
```

Require zero pending. [Verify runtime grants](database-migrations.md#verify-runtime-access) on the new tables, including access to `album_genres` and SELECT and DELETE on `insight_vocabulary` for reading and invalidating mappings.

### 2. Check and synchronize the production dictionary

```sh
pnpm vocabulary:prod:status
pnpm vocabulary:prod:seed --dry-run
```

Both commands are read-only. If already synchronized, skip the seed. For an existing older version, optionally run [`pnpm vocabulary:prod:compare`](#compare-a-candidate-before-seeding) before writing. Review the version, digest and counts. Stop on conflicts or unexplained changes.

For a reviewed update, run the seed in an interactive terminal. Check the repeated preview and type `seed deeg 0.2.0` within 60 seconds for this release. Verify “Already synchronized.” afterward.

```sh
pnpm vocabulary:prod:seed
pnpm vocabulary:prod:status
```

### 3. Check and backfill production interpretations

After synchronization, optionally run [`pnpm vocabulary:prod:diagnose`](#diagnose-coverage-without-writing) for aggregate coverage. Check pending records with the read-only preview.

```sh
pnpm vocabulary:prod:backfill --dry-run
```

Stop on invalid records. If pending is zero, skip the write. Otherwise use a quiet period. Check the repeated preview and confirm with `backfill deeg 0.2.0` within 60 seconds for this release. The command checks the files and database again after confirmation.

```sh
pnpm vocabulary:prod:backfill
pnpm vocabulary:prod:backfill --dry-run
```

Check the [expected results](#expected-results-for-this-release) and remove temporary access. New interpretations or edits can create pending work after a successful pass. See [report and recovery](#report-and-recovery) for retries.

## Phase 4 rollout

Apply 0014 and synchronize the 0.2.0 dictionary before starting the updated application. Configure the existing `MUSICBRAINZ_USER_AGENT` contact in `.env.local` for development or the server environment for production. Restart the local server or deploy the updated application. [Community genres](../METADATA.md#release-group-genres) are automatic in both environments and independent of the optional credit settings.

Check a normal uncached verification for a release group with supported genres. In About the sound, check the community genres, the link under **Sources**, a prose edit and restore. Ordinary scan and insight charges can still apply. Existing albums acquire evidence on subsequent verification after cache expiry. Opening album details alone does not fetch genres. No bulk refresh is required.

## Phase 7 verification and recovery

**Hold canonical ranking for review.** The [offline comparison](../TESTING.md#ranking-review) found fewer relevant results and more false positives on synthetic fixtures. A passing regression test means the results are reproducible. Listener relevance still needs review. No paid measurements were made in Phase 7.

### Local rehearsal

1. Run the [local workflow](#local-workflow) on a local database. Keep the 0.2.0 snapshot and its digest with the release. Use `pnpm test:integration` for the disposable migration rollback, repeated seed and backfill rehearsals.
2. Run `pnpm vocabulary:evaluate` and `pnpm vocabulary:measure` offline. Follow the [ranking review](../TESTING.md#ranking-review) with independently judged libraries. Compare missed pairs, new matches and lost explanations. Record a decision on each regression before changing scoring.
3. For a staged server, configure the two variables below in local `.env.local` or the deployment's runtime environment. Restart the server after changing them. Both default to false, so **set them before deploying** to hold activation. The automated test database runner overrides both to false and tests the controls separately.

```env
AI_ENRICHMENT_PAUSED=true
VOCABULARY_LEGACY_SCORING=true
```

| Setting when true | Effect |
| --- | --- |
| `AI_ENRICHMENT_PAUSED` | Serves compatible saved insights. Blocks new automatic and manual enrichment before credentials, usage reservations or provider dispatch. In-flight requests can finish. Identification and other operations remain available and can incur charges. |
| `VOCABULARY_LEGACY_SCORING` | Uses the selected account's full saved tag strings, personal edits and original spelling aliases for both sides of sound matching. Ignores community substitutions, vocabulary projections and five-tag truncation for scoring. Explanations can contain historical terms. Keeps current compatible readers, editor, weights, credit flags and merge order. |

### Production sequence

1. Use the [production procedure](#production-procedure) with temporary access. Check `pnpm db:migrate:prod:status` first. Expect 15 applied through 0014. Phase 7 adds no migration. Stop if unexpected migrations appear. If behind, review and apply only the expected migrations with `pnpm db:migrate:prod` and recheck.
2. Check `pnpm vocabulary:prod:status`. Expect 0.2.0, 2,732 tags and 1,196 aliases, already synchronized. Run `pnpm vocabulary:prod:backfill --dry-run` and stop on invalid rows. Skip writes when current. Follow the production procedure for any required seed or valid pending rows and repeat the preview. Remove temporary access.
3. Stage the server and editor together with both controls true. Preserve existing credit and connection settings. Reload clients. On a test account with saved insights, verify compatible records, alias selection, prose-only editing, clear and restore, and sound and credit explanations. Check that usage did not increase. Avoid scans and fresh provider requests during this check.
4. Only after ranking review, set `VOCABULARY_LEGACY_SCORING=false`, restart and repeat the saved-record checks. Separately, keep enrichment paused until [provider measurements and budget checks](#local-checks-and-measurement) have been authorized and reviewed. Set `AI_ENRICHMENT_PAUSED=false` to allow new requests. A future visit to an uncached album can then incur a charge. No bulk regeneration is required.

### Recovery

Set both controls true and restart the compatible build. Verify the saved records, edits, usage and independent connections again. Keep both prompt readers and the additive schema. Never restore an old database over new edits, delete originals, rerun paid generation or force a version downgrade.

If the dictionary caused the incident, prepare the last known good mapping contents as a **new higher version** with verified manifest counts and checksums. Archive the replaced snapshot, preserve stable keys and review changes locally with the comparison, seed and backfill previews. Rehearse on a disposable database before repeating the production procedure. Stop on conflicts or invalid records. Confirm synchronization and an empty pending preview before reconsidering activation. The scoring switch alone leaves the editor and display dictionary unchanged.

## Phase 6 rollout

Unless paused, this build uses `enrich_v2` for missing insights. Compatible `enrich_v1` results and personal edits remain available. No new migration or dictionary version is needed. Complete the provider checks **before enabling generation**.

### Local checks and measurement

Follow the [local workflow](#local-workflow) first. Use the same models, timeout and reviewed dictionary as the intended deployment. Run from the repository root.

```sh
pnpm vocabulary:validate
pnpm vocabulary:measure
pnpm exec vitest run tests/genre-cap.test.ts --reporter verbose
```

The default measurement works offline. It validates the checked-in snapshot, prepares the same compact lists as the app and reports the JSON data size, descriptor count, output limit and any configured hosting limits. With 0.2.0 the fixed fixture contains 500 descriptors and 6,852 bytes of input data. The byte count excludes instructions, schema and provider overhead. It cannot predict billed tokens. See the [genre comparison](../TESTING.md#controlled-enrichment-and-editing).

**Live measurements incur provider charges.** Use an authorized test key and a spending cap. In local `.env.local` configure `AI_REQUEST_TIMEOUT_MS` and the matching `OPENAI_MODEL` and `OPENAI_API_KEY` or `GEMINI_MODEL` and `GEMINI_API_KEY`. Run the corresponding command once per provider you intend to use. These commands bypass the app's usage ledger and hosting limits. Each submits a fixed public album example directly to the selected provider without reading a database, user content or stored credentials.

```sh
pnpm vocabulary:measure --live openai
pnpm vocabulary:measure --live gemini
```

Record model, input tokens, output tokens and milliseconds. Check the provider's usage record for any additional billable tokens. On error or missing counts, stop and check provider usage before retrying. Verify that even the largest allowed call fits the timeout and spending policy. The fixture is a sample, not a worst-case estimate. For hosted use, check that `HOSTED_REQUEST_MAX_MICRO_USD` covers the more expensive of recognition and enrichment, allowing for the full 2,048 output tokens, and fits within `HOSTED_DAILY_BUDGET_MICRO_USD`. The app reserves the configured maximum per request. Keep hosted access disabled if its budget has not been verified.

### Production checks

Follow the [production procedure](#production-procedure) for temporary access and target checks. Run these read-only commands in order, checking each result before continuing.

```sh
pnpm db:migrate:prod:status
pnpm vocabulary:prod:status
pnpm vocabulary:prod:backfill --dry-run
```

Expect 15 applied through 0014, zero migrations pending, 0.2.0 already synchronized and zero invalid interpretations. If behind, use the production procedure to apply only reviewed pending changes. New or edited records can appear as pending in the backfill preview. The app maps them on demand. A repeat backfill is optional for valid pending rows. Remove temporary database access after checks.

Deploy the server and UI together. Reload open clients before editing because the API now requires canonical tag IDs. On a test account, check a saved v1 record opens without another usage charge. Check alias search, adding and removing selections, saving prose without changing older labels and restoring. Check both genre and mood explanations in Related discoveries. Only with approved spend, verify one new enrichment and its usage row. No bulk regeneration or rescan is needed.

If activation fails, stop new paid requests and review the [recovery procedure](../PROD.md#release-and-recovery). Preserve existing records. A build reading only v1 cannot show newly created v2 records, so keep both versions readable when reverting generation behavior.

## Phase 5 rollout

This application release keeps `enrich_v1`, migration 0014 and vocabulary 0.2.0. No new environment variable, schema change, dictionary release, rescan or regeneration is needed. Use the same checkout as the deployment. Run the checks separately for each database.

| Check | Local | Production |
| --- | --- | --- |
| Schema | `pnpm db:migrate:status` | `pnpm db:migrate:prod:status` |
| Dictionary | `pnpm vocabulary:status` | `pnpm vocabulary:prod:status` |
| Saved mappings | `pnpm vocabulary:backfill --dry-run` | `pnpm vocabulary:prod:backfill --dry-run` |

1. Follow the [local](#local-workflow) or [production](#production-procedure) prerequisites. Check each result before continuing. Expect 15 migrations applied, none pending, and 0.2.0 synchronized. If behind, use the corresponding workflow above before checking mappings.
2. Investigate invalid records. If valid rows are pending after newer scans or edits, the application resolves them on demand. To refresh the stored mappings, use the environment's backfill command above and repeat the dry run. Skip writes when pending is zero. Remove temporary production database access after checks.
3. Deploy the tested build. Open an album with known saved insights under the same provider and model. Confirm the saved interpretation and Related discoveries load without a new enrichment request or usage charge. Use a test account to check a prose-only edit, untouched historical fields and restore. Avoid restoring real personal edits for testing.
4. If needed, redeploy the previous compatible build. Keep all source data and mappings. No database rollback is required.

## Compare a candidate before seeding

For a database already on 0.1.0 with migration 0013, compare **before** running the seed step. No new migration, seed or backfill is required to compare. For production use the existing operator Mac, trusted network and Keychain migration account. Remove temporary network access after use.

| Target | Read-only command |
| --- | --- |
| Local Compose | `pnpm vocabulary:compare` |
| Production | `pnpm vocabulary:prod:compare` |

Both commands validate the local candidate and check the latest seeded version against its [archived snapshot](../../src/vocabulary/history/0.1.0/manifest.json) or the current files when versions match. The database digest and dictionary must agree. On missing history or drift, stop and check the files and target. Seeding to fix a comparison error would change the baseline.

The CLI runs one repeatable-read, read-only transaction. It maps the same owned interpretations twice in batches of 100 using the same matching policy, including Drums → Drum kit. It does not rely on previously backfilled tags. No account IDs, raw labels, descriptions, credentials or per-album results are included. Share only the JSON between `BEGIN VOCABULARY COMPARISON` and `END VOCABULARY COMPARISON`.

- Check `current` and `candidate` first. For this review expect 0.1.0 and 0.2.0. Comparing an already seeded candidate with itself should give zero changes.
- `records` counts owned interpretations. `invalid` counts malformed inputs excluded from both sides. `personalVersions` counts valid personal edits. `changedRecords` counts interpretations where mapped selections or inferred genre overrides differ, excluding version-only changes.
- AI and personal counts are separate. The total percentage is weighted by input occurrences. `percent` measures exact and approved alias matches before deduplication and the cap. `deltaPoints` is candidate minus current in percentage points, rounded independently. Empty denominators produce null.
- `deltaRetained` compares final tag counts. Review `lostKeys` even if totals improve. This counts previously retained keys absent from the candidate section, including displacement by earlier matches under the five-tag cap. `changedSections` includes ordering changes. `recoveredSections` and `emptiedSections` count sections gaining their first or losing their last retained key.

Review results before choosing to seed. Until the candidate is seeded, the existing diagnose and backfill commands require the matching older checkout. The comparison command is the one designed to span versions.

## Read the report

Validation checks the [manifest](../../src/vocabulary/manifest.json), five file digests, record counts, field shapes, category-scoped identities, normalized names and alias destinations. The printed SHA-256 is over the exact manifest bytes, including its data checksums. Draft 0.2.0 contains 2,732 entries and 1,196 aliases. Draft status is informational. The application uses active entries from the synchronized database.

Status and dry run perform the same comparison in a read-only transaction. Both show the target and current version and aggregate counts by category, plus a separate aliases row. A pending change alone returns success.

| Column | Meaning |
| --- | --- |
| added | New tag or alias rows |
| adopted | Existing tags that will acquire a vocabulary key while keeping their UUID and legacy name |
| updated | Changed metadata, alias destinations or reactivated rows |
| retired | Entries removed or deactivated in the snapshot that will remain stored but inactive |
| unchanged | Matching entries that need no update |
| conflict | A legacy name already belongs to another stable key. Resolve the snapshot before proceeding |

Expect different adoption counts across databases. The current trigger maps “hip hop” to the old “hip-hop” tag. The seed reuses that UUID because the dictionary lists the reverse spelling as an alias. An exact match on a free-form tag can acquire vocabulary metadata from the public file. The CLI never exports a private label, adds it to the files or changes account ownership.

## Updates and recovery

Keep stable category keys and MusicBrainz IDs across renames. Follow [source and review notes](../../src/vocabulary/SOURCES.md). Increment the numeric major.minor.patch version and update counts and hashes for every revised snapshot. Never edit an applied manifest in place. The command rejects downgrades and changed digests for a recorded version.

A write takes the migration advisory lock, locks dictionary tables against competing writes, recalculates the plan and verifies the result before committing the version in the same transaction. Reads remain available. Table lock waits are limited to five seconds and statements to 30 seconds. An unchanged repeat writes nothing. Reapplying the same verified files can repair dictionary drift. Seeding never deletes retired rows.

If a seed fails, check status before retrying. An interrupted connection during commit can leave the outcome unknown. A failed seed does not reverse a successful schema migration. For incorrect published data, prepare a corrected higher version, review a dry run and apply it. Leave historical references intact.

## Diagnose coverage without writing

Run one command against a synchronized dictionary with migration 0013 applied. Use the same production connection prerequisites as the [production procedure](#production-procedure).

| Target | Command |
| --- | --- |
| Local Compose | `pnpm vocabulary:diagnose` |
| Production | `pnpm vocabulary:prod:diagnose` |

Both commands verify the snapshot against the database and scan owned interpretations in one repeatable-read, read-only transaction. No confirmation, migration, seed, provider call or backfill is performed. Copy only the JSON between `BEGIN VOCABULARY REPORT` and `END VOCABULARY REPORT` for review. It contains aggregate counts and public candidate names. It excludes original labels, text, hashes and record or account identifiers. The personal section contains counts only.

Phase 3.1 accepts the existing “Drums” alias for “Drum kit” in the historical resolver. The vocabulary files and digest are unchanged. `drums` counts those occurrences by source before deduplication and capping. `pending` counts records whose projection differs or is missing, including records affected by the new rule. They are only updated by an explicit [backfill](#backfill-saved-interpretations).

- `matched / input` measures coverage before duplicate removal and the five-tag limit. `retained` counts keys after both steps.
- `nonempty` counts originally populated sections and `emptied` counts those with nothing retained.
- `distinctProblems` counts normalized unmatched or ambiguous terms. `recurring` counts how many occur in two or more interpretation records in that source and field. Multiple versions can belong to the same album.
- `reasons` counts unresolved occurrences. `withheld` means a known but unapproved or conflicting mapping. `spacing` flags a possible separator variant, `probe` a manually proposed synonym and `phrase` a longer expression containing a known label. `otherCategory` indicates a canonical label in another category. `multiple` and `noCandidate` mean the diagnostic cannot suggest a unique target.
- `suggestions` shows up to 15 public AI candidate targets per section with occurrence counts. These are review hints only. The diagnostic never uses them to change coverage, add an alias or modify a stored interpretation.

## Backfill saved interpretations

Use this after migration `0013_insight_vocabulary` and vocabulary synchronization. The migration creates an empty table and an invalidation trigger. Only the backfill command populates it. No AI, MusicBrainz or billing requests are made.

### What gets mapped

The CLI processes every owned insight revision currently stored, across accounts, providers, models and prompt versions. Each record is independent. It reads only the five tag sections from each AI and personal payload, plus identifiers needed for the mapping. It skips ownerless records. The derived row contains stable vocabulary keys in source order. Genres and subgenres use the same dictionary and separate five-key caps. Originals, personal payloads, timestamps, revisions, legacy links and suggestions remain unchanged.

- Normalize Unicode NFC, whitespace and case. Match active keys or names within the category. Keep punctuation and accents distinct.
- Use explicit curated aliases and inline aliases except “Sarcastic”. For MusicBrainz genre names, accept registered spacing or hyphen variants and the specific R&B and drum and bass spellings in [the shared alias rules](../../src/lib/vocabulary-match.mts). Do not infer new spellings. Search hints, untyped aliases, other unreviewed synonyms and conflicting matches stay out of automatic mapping.
- Keep the first five distinct mapped keys per section. Preserve an empty personal section separately from an absent personal version.
- Compare both genre fields before capping, ignoring order, duplicates and accepted spelling differences. The inferred override is `none` for unchanged fields or no edit, `cleared` when both fields were emptied, `changed` for a clear difference among resolved labels, or `review` for a difference involving unresolved labels. These are inferences from the stored versions.

### Report and recovery

The terminal shows counts only. No raw labels, account IDs, album IDs or prose appear in the report.

| Count | Interpretation |
| --- | --- |
| records, pending | Owned interpretations scanned and valid rows needing insertion or replacement at the start of their batch |
| written, skipped | Rows written during the pass and rows skipped because of locking, changed revisions or removal |
| invalid | Malformed historical tag arrays that could not be safely projected |
| exact, alias | Input occurrences matched before deduplication |
| ambiguous, unmatched | Recognized but withheld terms and unknown terms, respectively |
| duplicates, overflow, retained | Repeated matches removed, distinct matches beyond five, and keys kept |

AI and personal totals are separate. Unmatched and ambiguous terms remain in the originals. They do not cause a failed run. The report counts stored versions rather than unique albums.

Each pass takes the migration advisory lock for the scan, excluding other backfills, seeds and migrations. A production prompt holds no lock. Batches of 100 use ascending insight IDs. Each write batch checks current revisions under row locks and verifies saved values before committing. A busy row is skipped and retried in one additional pass. The final read-only verification compares all current projections. Concurrent activity can make new work pending.

On failure, committed batches remain safe. Repeat the dry run and rerun the write command to process outstanding rows. Identical projections are left untouched. If invalid rows persist, investigate the source shape privately without deleting or rewriting interpretations. If the version, digest or dictionary contents differ, verify the release and synchronization status first. There is no destructive rollback or automatic regeneration.
