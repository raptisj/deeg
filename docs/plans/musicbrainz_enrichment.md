# MusicBrainz enrichment and Related discoveries

**Implementation and rollout plan · 18 December 2026**

Help listeners see who played on a record and find those people or compositions elsewhere in their own History and Library. Start with MusicBrainz only. Keep scanning fast, preserve existing sound matches and make documented connections useful even without AI insights. Implement before the [controlled vocabulary plan](controlled_vocabulary.md). The checklist describes the target rollout. The implementation status below records what has actually been exercised.

## Local implementation status

| Phase | Result | Remaining gate |
| --- | --- | --- |
| 1. Coverage and access | Reviewed [field classifications and sources](../METADATA.md#optional-musicbrainz-credits). Limited public probes ran without account data. | Confirm hosted access. Complete the representative coverage study and review real pairs. |
| 2. Collection | The adapter keeps ordered group artist IDs from verification. Detail refresh uses a complete release browse and a single release lookup, with bounded retries on the shared queue. | Compare scan latency under realistic mixed traffic. |
| 3. Storage | Migration 0008 adds an independent versioned snapshot and two indexed relationship tables. Local tests cover upgrades, stale generations, failures and empty refreshes. | Apply only through the reviewed migration process. No production changes made. |
| 4A. Explanations | Display mode adds linked evidence to existing sound results. Tests preserve sound order and scores. | Review source quality on a larger sample before enabling. |
| 4B. Eligibility | Optional expansion works without AI insights. Unit and database tests use synthetic people and compositions. | Leave disabled pending review of relevance, coverage and displaced sound matches. |
| 5. Rollout | [Independent runtime switches](../SETUP.md#optional-album-credits) default off. | No deployment or production evaluation. |
| 6. Vocabulary | [Handoff](controlled_vocabulary.md#starting-point-after-musicbrainz-enrichment) preserves separate sound and credit evidence. | Canonical vocabulary, genre assignments, prompts and editing remain future work. |

### Evidence and limitations

Local validation on 18 December 2026 passed lint, typecheck, 127 unit tests, 49 integration tests and a Turbopack production build. Playwright passed 39 tests across desktop and mobile, with the mobile hover test skipped. Test databases were disposable. The public probes below ran separately from automated tests.

- The initial public probe returned 13 editions for Nine Inch Nails’ *Year Zero*, with one matching the earliest date and title. Browse and release payloads were 9,081 and 103,233 bytes. A separate run through the implemented adapter parsed 16 tracks, 54 track-level performer or producer entries, no release-level people and 16 work links. These are counts of entries, not distinct people. Both optional requests needed a retry. Probes involving *Kind of Blue*, *Mulatu of Ethiopia* and *Vespertine* encountered HTTP 503. One successful album cannot establish catalogue coverage.
- On a disposable local PostgreSQL database, a synthetic account with 5,000 Library albums, ten credits each and one performer shared by 500 albums returned 500 evidence rows in 22.865 ms in one `EXPLAIN ANALYZE`. The plan used `credits_by_artist` and `credit_identity`. This excludes transport, validation, ranking and rendering. It is not a production latency estimate.
- The [credit fixtures](../../tests/credits.test.ts) exercise ambiguous editions, overlapping recordings, same-name artists, shared works, aliases, independent matches, missing evidence and the protected first two positions. They do not measure listener preference. Use the same reviewed pairs for explanation-only, fill-empty-only and displacement experiments before enabling expanded ranking.
- The implementation keeps the existing insight query and adds a separate account-scoped membership query for factual evidence. This preserves current insight selection and allows independent rollout. A connection is represented by structured people or work evidence alongside optional sound tags. Source links are constructed from validated IDs.
- The [reference selection rule](../METADATA.md#optional-musicbrainz-credits) compares recording sequences when several editions qualify. The current version omits writers, studio and label details, duration, and work-level artist traversal. Group and release credits remain separate. Sound scoring still uses the original text-based artist comparison. No credit data is added to an AI prompt.

## Product decisions

- Keep the MusicBrainz release group as the album identity. Enrich only after verification. An unsuccessful scan still follows the existing recovery flow. Search changes, other catalogues, pressing identification and artwork are outside this phase.
- On album detail, show an optional **Album credits** section with roles, source link and the reference release used. Put track-specific evidence next to the relevant track. For example, “Piano on track 3” claims nothing about the rest of the record. Omit unsupported fields. Keep **About the sound** and personal edits separate.
- Keep one **Related discoveries** list of up to three distinct albums. Explain each result with the strongest available evidence. For example, “Sam Lee plays bass on both releases” requires matching performer and instrument credits on each. “Both include a version of ‘Night Train’” requires a shared work identity. Link to the supporting credits on each album. These examples are illustrative.
- Fetch no AI interpretations for this feature. Leave the existing album page generation policy unchanged. No new prompts, paid regeneration, embeddings, persisted rankings or background service.

## 1. Establish coverage and permissions

- [ ] Check the [MusicBrainz data classification](https://musicbrainz.org/doc/MusicBrainz_Database), [API documentation](https://musicbrainz.org/doc/MusicBrainz_API), [rate limits](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) and [hosted access requirements](../METADATA.md) before implementation. Record storage, display, attribution and hosted-use decisions per field. Exclude unresolved fields, annotations, ratings, free-form tags and community genre assignments. Send no new fields to AI providers.
- [ ] Build a permitted public fixture set covering sparse and detailed records, different eras and regions, compilations, collaborations, classical works, live recordings, reissues and multi-disc sets. Include human-reviewed positive and misleading pairs. Never export private libraries. Test the same candidate sets before and after each change.
- [ ] Measure how often the reference release is unambiguous, how many records have each role or work, and how many pairs share useful evidence. Report denominators, response sizes, request counts, queue delays and failures. Compare scan latency under load with enrichment off and on. Use approved, limited probes only. No library crawl.
- [ ] Prioritize artist identities, performers and producers. Advance work links, writers and instrument details only when coverage and evidence quality justify them. Tracklists, durations and labels can aid display. Exclude label, duration, track count, studio and title similarity from ranking. Defer fields with no user-facing use.

## 2. Collect evidence without delaying scans

1. **Identity.** Keep the [existing verification checks](../METADATA.md#search-and-verification). Retain ordered artist MBIDs and credited names from the existing artist-credit response where valid. Preserve the display credit including join phrases. Validate optional fields independently with Zod. Missing extras must never prevent verification or change the scan result.
2. **Trigger.** Render stored details immediately. On a visible, authorized album page, request missing or stale details through a same-origin POST. Derive the account from the session, validate the internal album ID, recheck completed scan or Library access, and resolve the MBID on the server. No fetch on prefetch, list views, ranking, or failed scans. Share concurrent loads by release group after authorization. Apply account limits and a shared per-album retry cooldown.
3. **Choose a reference.** Browse releases for this group. Prefer an official, original standard release consistent with the group's earliest date and title. Exclude apparent deluxe, bonus and expanded variants. Compare partial dates only at known precision. Require a strict majority with identical ordered recordings and allow only trailing extras on the remaining editions. Within that majority prefer an exact date, then break ties by MBID. If the result is truncated, conflicting or ambiguous, retain group-level facts only. Never combine all editions or claim to identify the photographed copy.
4. **Read the release.** Pilot one bounded release lookup including media, recordings, artist credits and artist relationships. Test recording-level relationships, work links and work-level artist relationships against real response shapes before enabling them. Verify returned release and parent group IDs, relation direction, role type IDs and scope. Use explicit performance, production, composition and writing relationships. An artist credit alone does not establish an instrument. Avoid per-track lookups.
5. **Protect capacity.** Start with at most two additional logical requests per refresh, one browse and one lookup. Use the existing [adapter](../../src/server/metadata/musicbrainz.ts), User-Agent, response limits, bounded retries, deadline and [deployment-wide throttle](../../src/server/metadata/throttle.ts) of one request per second including retries. Add a low-priority admission check before each optional request. Yield to queued scans, skip under load or cooldown and never create a second queue that bypasses the limiter. Measure remaining contention from in-flight requests.
6. **Refresh.** Trial a 30-day freshness window for complete data, seven days for confirmed empty results and increasing failure cooldowns starting at five minutes. Respect longer provider deferrals. Tune against the audit. Distinguish unavailable, incomplete, valid empty and successful responses. Keep last good data with its original timestamp on failure. Mark stale sources and suppress disputed evidence. Avoid automatic client retries. Revalidate album and related queries on a successful change.

## 3. Store reusable facts safely

The [current metadata upsert](../../src/server/repositories/metadata.ts) writes an empty metadata object on verification. Isolate enrichment from that write. Store each permitted snapshot once per shared album. Keep listening history, membership, interpretations and edits scoped to the account.

| Proposed storage | Contents and safeguards |
| --- | --- |
| `album_metadata_snapshots` | One row per internal album ID. Include group MBID, optional reference release MBID, source URLs, selection rule and schema versions, per-scope status, last attempt, successful fetch time and retry time. Keep a bounded, validated display projection for media, track positions, titles, durations and labels when used. |
| `album_credits` | Album, source entity type and MBID, artist MBID, display name, stable role ID, optional instrument ID and credit order. Preserve group, release, recording and work scope. Link track appearances through recording IDs. |
| `album_works` | Distinct album, recording and work MBID links, with work title for explanations. Keep arrangements, medleys, excerpts and uncertain links out of matching until reviewed. |

- [x] Use additive Drizzle migrations with reviewed SQL, foreign keys, uniqueness including nullable scopes, and indexes for album reads and reverse artist/role and work lookups. Keep display JSON out of ranking queries. Validate all external and stored projections with Zod. Reject oversized or malformed evidence. Store no raw responses or photos.
- [ ] Fetch outside transactions. Atomically replace complete evidence and its projection after checking identity and snapshot generation. Ignore late responses. A change of reference release replaces its dependent facts together. A valid complete empty refresh removes obsolete facts for that scope. A failed or partial fetch must never clear good evidence or mix releases. Keep identity refreshes independent.
- [x] Start with empty optional tables. Populate existing albums on eligible detail visits. No mass backfill, rescan or changes to insight versions. Rehearse fresh and upgraded databases, retries, concurrent refreshes, identity re-verification and safe disablement.

## 4. Improve Related discoveries in two steps

### A. Explain existing matches first

Freeze the [current sound score](../../src/server/similarity/score.ts) as the baseline. Genres and subgenres contribute 30, moods 25, characteristics 20, instruments 10, decade 10 and artist credit 5. Keep two shared tag categories, the provisional 33-point cutoff and [current tie-breaks](../../src/server/similarity/rank.ts). Add credit explanations to eligible matches without changing membership or order. Compare exact ordered artist identities with the existing text comparison offline before changing its five points.

### B. Test additional connections

Use a separate eligibility rule so sparse credits never lower a sound score. The following is a trial to evaluate on reviewed pairs.

- Match exact MBIDs with compatible roles. Count each person once across tracks, aliases and roles. Exclude placeholder artists, generic credits and incidental roles. A shared headline artist alone is insufficient. A principal artist with a documented playing role on another artist's record can qualify. Ignore an instrument, genre or name alone.
- Require two distinct shared performers, or a shared performer plus a different shared producer, or one shared work performed on distinct recordings by different credited artists. Exclude simple reissues, repeated recordings and compilation-only overlap. Keep writers as explanatory context initially. Check for misleading links through prolific contributors and standards.
- Keep the top two qualifying sound matches when available. Choose the strongest qualifying connection outside those two for the next slot, then fill vacancies with remaining sound matches and eligible connections in that order. With no sound matches, allow up to three documented connections. Merge reasons for duplicate albums. Never fill empty slots with weak matches.
- Order connections by distinct qualifying people capped at three, then distinct shared works capped at two, then latest scan or save and internal album ID using the same ordering as sound matches. Use deterministic reason selection. Compare this policy with explanation-only and filling empty slots only. Allow displacement of a third sound match only if reviewed results justify it. With no usable evidence preserve today's results exactly.

### Required application changes

- [ ] Authorize the current album first. Replace the insight-first [candidate query](../../src/server/repositories/insights.ts) with the union of the account's completed scans and Library, aggregated to one row per album. Exclude the current album. Left join only eligible insights for this owner and provider version. Keep personal edits authoritative. Join compact matching evidence within that scope in bounded queries. Avoid cross-products and per-album calls. Inspect query plans on large libraries.
- [x] Remove the [service early return](../../src/server/services/albums.ts) and [UI insights gate](../../src/features/discovery/related.tsx) only when connection results are enabled. Missing insights on either side disable sound scoring for that pair. Missing credits disable connection scoring. Removal from both lists revokes access immediately.
- [ ] Extend the [Zod response](../../src/lib/related.ts) with typed sound, connection or combined reasons. Keep two to four shared tag categories for sound results. Require qualifying structured credit or work evidence for connection-only results, which may have zero tags. Limit to three unique albums. Render factual text from templates with source links. Keep personal labels separate. Test empty, loading and unavailable states without implying AI is required.
- [ ] Recompute on demand using local data only. Invalidate account-local results after refresh, edits, restore, provider changes and membership changes. Recheck shared snapshot freshness on subsequent views. Never publish account activity through shared caches or diagnostics.

## 5. Acceptance and rollout

- [ ] **Vitest** covers identity and role mismatches, same names with different IDs, aliases, duplicate tracks, partial dates, ambiguous editions, shared works, missing data, cutoff boundaries, ordering, deduplication and exact parity when evidence is absent.
- [ ] **Integration** covers unauthorized and cross-account requests, Library-only access, deleted entries, stale and malformed data, concurrent writes, retries, throttling and no extra calls during scans or ranking. Assert no AI requests or charges from metadata or related endpoints. Use mocked providers.
- [ ] **Playwright** covers mobile and desktop credit details, source links, explanations with and without insights, manual edits, refresh and removal. Run lint, typecheck, unit and integration suites, Turbopack build and relevant E2E tests per [testing guidance](../TESTING.md). Record actual results at implementation time.
- [ ] Compare precision at three, useful connections gained, displaced relevant albums, false explanations, empty lists and coverage by metadata density. Review cross-genre discoveries separately from sound similarity. Require traceable reasons, no account leakage, unchanged baseline without evidence and no added scan requests. Keep explanation-only behavior if ranking gains or acceptable latency are unproven.
- [ ] Release in reversible steps with independent controls for fetching, displaying credits and expanding eligibility. Start with the audit, then storage and detail display, then explanations, then reviewed ranking. Roll back ranking to sound-only and disable optional fetches independently. Retain compatible reads and existing data. Update current product and API docs only as behavior ships.

## 6. Handoff to controlled vocabulary

Carry forward the tested sound baseline, connection policy, source identifiers and paired evaluation fixtures. The [next plan](controlled_vocabulary.md) owns genre associations, canonical tag IDs, aliases, five-tag limits, editor changes and prompt migration. Keep musician and work IDs separate from tag IDs. Map instrument IDs only through reviewed mappings. A documented instrument credit must never silently become a personal or AI tag. Evaluate vocabulary changes with the accepted connection policy held constant, then repeat the combined regression suite.
