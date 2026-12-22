# MusicBrainz credits and connections rollout

**Implemented behind three switches, all off by default.** The [product brief](../product/musicbrainz_enrichment.md) describes the reference release, evidence and connection rules. Migration 0008 and [local tests](../TESTING.md#related-discoveries) cover the implementation. Limited public probes and synthetic fixtures do not establish production coverage or relevance.

## Coverage and access

- [ ] Confirm hosted access and review [per-field use, attribution and storage](../METADATA.md#optional-musicbrainz-credits) for the intended deployment. Exclude unresolved fields.
- [ ] Assemble permitted public fixtures across regions, eras and metadata density. Include compilations, collaborations, classical works, live albums, reissues and multi-disc sets. Have people review both useful and misleading pairs. Keep private libraries out of the sample.
- [ ] Report sample sizes, unambiguous editions, coverage by role and work, and pairs with useful evidence. Use limited approved lookups. Avoid bulk refreshes.
- [ ] Compare scan latency with fetching off and on under mixed traffic. Measure request counts, response sizes, queue delays and failures. Inspect candidate query plans with a large synthetic library.

## Acceptance and rollout

- [ ] Hold [vocabulary scoring](../product/controlled_vocabulary.md) and fixtures constant. Compare sound alone, explanations only, filling vacancies and allowing a connection to displace the third sound match. Review prolific contributors, common standards and cross-genre discoveries separately.
- [ ] Report precision among the top three, useful connections gained, relevant results displaced, false explanations and empty lists by metadata density. Require traceable sources, unchanged results without evidence, account isolation and no additional requests during scans or ranking.
- [ ] Follow the [migration guide](../guides/database-migrations.md) and [switch instructions](../SETUP.md#optional-album-credits). Verify the target schema before enabling fetching. Review source accuracy and latency before displaying credits. Check source links, stale data and Library-only albums on desktop and mobile.
- [ ] Keep expanded eligibility off until the review supports it. If relevance regresses, turn off connections first. Display and fetching can be disabled independently while preserving stored evidence. Record the decision and sanitized results in the [release checklist](../PROD.md).
