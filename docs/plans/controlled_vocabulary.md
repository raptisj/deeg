# Controlled vocabulary and related discoveries

**Proposed implementation plan · 18 December 2026**
No code, data changes or rollout are included in this proposal.

Use MusicBrainz for genre terminology and, where permitted, community genre evidence. Give OpenAI and Gemini the same short lists for moods, musical characteristics and instruments. Preserve existing interpretations and personal edits without triggering paid regeneration. Continue ranking related discoveries on demand within each account.

## Starting point after MusicBrainz enrichment

Follow [MusicBrainz enrichment and Related discoveries](musicbrainz_enrichment.md). At kickoff, record which storage, credit explanations and connection eligibility rules actually shipped. Reuse its permitted sources, coverage audit, reference-release policy and reviewed album pairs. If only explanations shipped, keep that baseline. Do not enable a new connection ranking as part of vocabulary migration.

Keep two kinds of evidence distinct. **Sound similarity** uses effective tags, including private corrections. **Musical connections** use documented artist, role and work identities. A vocabulary update can change the former while preserving the latter. Where enabled, connections remain available with no AI interpretation or mapped tags on either album.

## User experience and tag limits

Set **five distinct tags maximum per section** for new insights, personal changes and the main album view. Genres, subgenres, moods, musical characteristics and instrumentation each have their own limit. In **About the sound**, users may select only active vocabulary entries for each section. Summary and context remain free-form.

- Ask for the strongest two or three descriptors when supported. Allow zero through five. Never fill unused slots just to reach five.
- Use a searchable multi-select with a count and accessible remove actions. Typing or pasting only filters results. Enter selects a highlighted option. Never create a tag from search text, including on blur or save. When nothing matches, offer to change the search. At five, explain how to replace a tag. Reject a sixth on the server. Keep the existing 80-character limit. Resolve aliases and duplicates before counting.
- Five sections can still produce 25 chips. Start with up to three per section on mobile and let users expand to five. Hide empty groups in the read view. Test whether the extra interaction helps.
- Keep historical originals and personal versions intact, including tags beyond five. Expose all prior values in a separate read-only detail view with a clear overflow count. A change to one section must never truncate another. When replacing an over-limit section, show what will change and require an explicit selection of up to five. Keep the prior values recoverable under the account's existing retention and deletion rules.
- Show the source of the effective genres. Keep community evidence, AI interpretation and personal corrections distinguishable. Keep unmapped historical labels private and read-only in the prior values view. Exclude them from suggestions and scoring. Preserve them on unrelated edits and allow explicit replacement with approved selections.

**Quality hypothesis.** A cap reduces clutter and can limit the penalty for extra unmatched labels in [weighted Jaccard scoring](../AI.md#similarity). For example, two shared moods among six distinct moods earn 8.33 points out of 25. Removing two unrelated moods raises that to 12.5. Removing a shared mood could instead lose the match. The cap is a product decision. Measure its effect on ranking before claiming an improvement.

## 1. Audit coverage and confirm permissions

- [ ] Run a read-only, account-safe aggregate audit. Count distinct labels, frequency-weighted alias coverage, ambiguous terms, sections over five, personal overrides and albums with two usable scoring categories. Separate AI and personal data. Keep raw private labels, descriptions, account IDs and photos out of reports and repository files.
- [ ] Measure release-group coverage on a representative permitted sample, including obscure releases. Extend the earlier audit with genre-specific measures. Count missing, broad-only, one to five and more than five supported genres, vote distributions and overlap with existing classifications. Use fixtures or approved lookups under the existing limiter. Avoid a bulk refresh of user libraries.
- [ ] Record sources and usage decisions in the proposed vocabulary source notes. MusicBrainz lists genre names, aliases and MBIDs as CC0 core data. Album genre associations are supplementary data under CC BY-NC-SA 3.0. Review storage, redistribution, attribution, hosted use and passing associations to AI providers separately from catalogue reuse. Check [data classification](https://musicbrainz.org/doc/MusicBrainz_Database), [download licensing](https://musicbrainz.org/doc/MusicBrainz_Database/Download), [API access](https://musicbrainz.org/doc/MusicBrainz_API) and [deeg metadata rules](../METADATA.md).
- [ ] Enable album associations only for permitted uses. If unresolved, keep the current identity lookup and use catalogue-validated AI genres. If provider sharing is restricted, omit community evidence from prompts. The local vocabulary can proceed independently.

## 2. Prepare versioned JSON in the repository

Use a proposed server-side `src/vocabulary/` directory. JSON defines the reviewed vocabulary distributed with deeg. PostgreSQL remains authoritative for runtime records, ownership, edits and associations. Never export private additions into the shared vocabulary.

| Proposed files | Source and scope |
| --- | --- |
| `genres.json`, `genre-aliases.json` | Full MusicBrainz genre catalogue and verified aliases, keyed by genre MBID. Exclude general user tags and album assignments. |
| `moods.json` | Approximately 100 independently curated moods. Group by emotional family for review only. |
| `characteristics.json` | 120–150 terms covering rhythm, harmony, melody, production, texture, structure, dynamics and vocals. |
| `instrumentation.json` | 100–150 instruments curated across traditions using the [instrument catalogue](https://musicbrainz.org/instruments) as a reference. Check reuse terms for any imported fields. Link stable instrument IDs to reviewed vocabulary keys where unambiguous. Never infer a tag from a performance credit or count it twice as musical evidence. |
| `manifest.json`, `SOURCES.md` | Vocabulary version, file checksums, retrieval dates, upstream URLs, licences, selection rules and change notes. |

Use stable keys, category, display label, aliases, optional family, provenance and active status. Preserve identifiers through renames and deprecations. Normalize Unicode, whitespace and case consistently. Distinguish aliases from related concepts. Reject collisions, invalid references, duplicate IDs and ambiguous category mappings with Zod and automated checks.

Propose a manual `pnpm vocabulary:sync-genres` once or twice a year. Retrieve a complete paginated [genre catalogue](https://musicbrainz.org/doc/MusicBrainz_API) or use the CC0 core dump for names and aliases. Verify alias coverage separately. Fail safely on incomplete downloads. Produce a reviewable diff of additions, renames, merges and retirements. Never delete existing identities automatically. This command updates candidate files only. Review and version the snapshot before database synchronization.

## 3. Synchronize PostgreSQL safely

Follow the [migration guide](../guides/database-migrations.md). Generate additive Drizzle migrations and review SQL, constraints, locks and the existing [tag trigger](../../drizzle/0006_shared_tags.sql). Rehearse on an isolated upgrade fixture and a fresh database.

- Extend `tags` with stable canonical identity, membership and active state. Preserve existing database IDs. Extend `tag_aliases` for category-scoped resolution. Resolve collisions with existing free-form records explicitly, without publishing private labels. Genres and subgenres retain a shared dictionary.
- Preserve `insight_tags` source, position and display field. Keep raw AI and personal values in `album_insights`, separate normalization status and vocabulary version from prompt provenance, and track explicit genre overrides. Update the trigger and backfill to use the same resolution rules. Unknown strings must never promote themselves into the approved dictionary.
- Record version and digest in a proposed `vocabulary_versions` table. Store approved community evidence separately in `album_genres` keyed by album and genre MBID, with support count, retrieval time and source. Keep private corrections account-scoped. Reference the same internal album ID as the enrichment tables. Keep genre evidence at release-group scope and independent of reference-release changes.
- Propose `pnpm vocabulary:seed --dry-run` followed by `pnpm vocabulary:seed`. Validate the manifest, serialize competing runs, upsert in a transaction, verify counts and record the applied digest. Repeating the same snapshot must leave rows and links unchanged. Reject a changed digest under an existing version. Retire obsolete entries without deleting historical references.
- Check application and database vocabulary compatibility before enabling new writes or prompts. On mismatch keep existing reads available and block incompatible generation before billing. Re-run deterministic mapping for affected labels after reviewed vocabulary changes. No background service or startup downloads.

## 4. Integrate MusicBrainz and resolve genres

Reuse the existing metadata adapter, throttle and source tracking. Preserve artist MBIDs, credited names and separately stored credit and work snapshots during verification. After the permissions check, extend the existing [release-group lookup](../../src/server/metadata/musicbrainz.ts) to request `inc=artist-credits+genres` in the same verification call. Retain the current User-Agent, one-request-per-second limit, deduplication, retry and identity checks. Validate optional evidence independently with Zod. A bad genre entry must not invalidate an otherwise verified identity. Preserve last good evidence on malformed or failed refreshes. Distinguish a valid empty result from a failed fetch.

Resolve the effective genre set in this order for both display and ranking.

1. **Explicit personal correction.** Respect a deliberate clear. Track genre changes separately because the current editor submits a complete interpretation. Editing prose alone must leave the genre source unchanged. Restore removes the override and shows the current automatic classification while keeping the original AI interpretation accessible.
2. **Usable MusicBrainz evidence.** Map positive-support entries to canonical identities, deduplicate and rank by support with a stable key tie-break. Keep the full permitted source evidence separately. Display at most five in Genres. Community associations are flat. Do not invent a parent hierarchy or label an association as a verified subgenre.
3. **AI fallback.** With no usable evidence, use validated saved or newly generated AI genres and subgenres. For broad-only evidence, allow supplementary AI subgenres under a small reviewed broad-genre rule. Until that rule is validated, prefer any usable community classification. Never ask for a second AI call. Retain unmatched labels for historical review and exclude them from canonical scoring.

Refresh evidence during ordinary future verification. Invalidate affected album and related-discovery queries after changes. Never copy a user's choices into shared album data.

## 5. Migrate saved insights before changing the prompt

The [current service](../../src/server/services/albums.ts) selects by provider, model and prompt version. A prompt change alone can make a paid interpretation appear missing. Ship compatible reads and automatic-generation safeguards first.

1. Add a legacy reader for existing 12-tag fields and separate five-tag validation for new writes. Update the [API contract](../API.md) to distinguish unchanged sections, explicit replacement and restore. Preserve revision checks. Avoid sending a shortened display projection as a complete replacement.
2. Explicitly allow reviewed previous prompt versions for the same owner, album, provider and model. Keep the current provider and billing boundaries. Prefer an applicable personal edit, then the current prompt, then the newest compatible record with stable tie-breaking. Use one consistent selection for display, editing, restore and sound ranking. Keep insight selection optional for eligible connection candidates. Avoid duplicate albums when multiple prompt versions are compatible. Bind edits to the selected record and revision. Leave ownerless rows inaccessible.
3. Dry-run mapping separately for AI and personal versions. Match canonical IDs, normalized names and reviewed aliases only. Compare legacy personal genre fields with the original after normalization to infer overrides. Preserve ambiguous edits for review. Report counts for exact, alias, unmatched, duplicate, over-limit and ambiguous cases.
4. Backfill derived associations in bounded, restartable batches. Skip and retry concurrent revisions. Preserve raw payloads, timestamps, provider, model, prompt version, scans, bookmarks and edits. Retain stored order for legacy selections without a confidence ranking. Use the first five distinct mapped tags per section for scoring unless explicitly replaced. Keep unmapped originals readable.
5. Verify before/after counts, unchanged source payloads, isolation, rerun stability, restore and zero provider calls or charges. No bulk MusicBrainz fetch, rescan or regeneration. A missing mapping, vocabulary update or migration failure must never mark an existing interpretation as absent. Preserve bookmark-only restrictions and explicit retry behavior.

## 6. Update enrichment, editing and ranking

- Share one compact vocabulary renderer across OpenAI and Gemini. Send active moods, characteristics and instruments plus permitted album-specific genres as data. Keep the full genre dictionary, aliases and family descriptions local. Keep summary and context free-form. Validate fallback genres locally.
- Apply the same five-tag policy in provider schemas, prompts, server validation, editor counters and display. Normalize, deduplicate and retain supported labels in relevance order. Handle invalid provider output without automatic paid retries. Measure actual tokens, latency and hosted budget reservations before activation.
- Search active canonical entries by category, name and alias. Return canonical labels and IDs only. Replace the current 1,000-result cutoff with filtered, paginated lookup across the full approved dictionary. Exclude historical custom terms even for their creator.
- For changed tag sections, accept only canonical IDs. Validate the payload with Zod and check active membership and category in PostgreSQL before saving. Reject arbitrary strings, unknown, retired or wrong-category IDs and excess selections without partial writes or new dictionary entries. Authorize every private read and mutation from the session.
- Keep the [sound weights](../AI.md#similarity), two-category requirement and provisional 33-point cutoff for sound matches only. Compare canonical identities and explain matches using displayed labels. Preserve the accepted connection rules, merge order, recency tie-break and three distinct results overall. A genre assignment alone cannot qualify a connection. If a pair loses sound eligibility, keep any independently qualifying connection and remove unsupported sound reasons. Compute on demand. No persisted scores, embeddings or genre hierarchy.
- Genres and subgenres remain separate five-tag sections but share one 30-point scoring category. Benchmark their deduplicated union against a combined five-tag scoring cap. For the capped variant, alternate the ordered fields starting with Genres, skipping duplicates. Use the union by default unless the benchmark supports a separate scoring cap.

## 7. Verification and rollout checklist

See [local results and regression analysis](../TESTING.md#ranking-review) and the [operating procedure](../guides/vocabulary.md#phase-7-verification-and-recovery). The synthetic baseline is frozen. Human review, live measurements and production activation remain pending.

- [ ] Freeze the accepted enrichment baseline on the same fixtures, including credit-only, sound-only and combined matches. Hold credit snapshots and connection policy fixed. Measure sound eligibility and final list changes separately. Check that edits, explicit clears, missing mappings, provider switches and rollback preserve independent connections and never duplicate an album or trigger paid generation.
- [ ] Compare current scoring, normalization alone and normalization with the five-tag cap on the same human-reviewed album pairs and candidate libraries. Include sparse, heavily tagged, cross-genre and obscure records. Track precision at three, missed relevant pairs, false positives, recommendation coverage and lost shared evidence. Compare both providers on equivalent fixtures. Review regressions before enabling the new ranking.
- [x] Test zero, one, five, six and twelve tags, aliases, unknowns, explicit clears, malformed community data, partial imports, competing edits, duplicate versions, account isolation and no unexpected billing. Exercise migration rollback and repeated seeds.
- [x] Verify typing, pasting, Enter, blur and save cannot create custom tags. Test alias selection, empty search results, direct API submissions of invalid tags, and editing prose on a record with legacy custom tags.
- [x] Use mobile Playwright scenarios for five populated groups, overflow history, keyboard and touch editing, changing only prose, restoring originals and refreshing related discoveries. Verify explanations and readable layouts at narrow widths.
- [x] Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, relevant `pnpm test:e2e` scenarios and `pnpm build` with Turbopack. Record actual results before release.
- [ ] Stage additive schema and compatible readers, seed the reviewed snapshot, rehearse and verify backfill, then enable new prompts, editor and scoring. If checks fail, disable new generation and revert vocabulary scoring to its pre-migration baseline, preserve the accepted credit and work behavior, retain compatible reads and revert to the last compatible mapping snapshot. Preserve all originals and new personal edits. Avoid destructive rollback.
- [x] Update product, API, database, AI, metadata, setup and testing documentation only as behavior ships. Document the deliberate historical prompt compatibility change to [current cache rules](../AI.md#insights).
