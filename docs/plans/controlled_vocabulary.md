# Controlled vocabulary evaluation and rollout

**Implemented locally.** [The product brief](../product/controlled_vocabulary.md) describes canonical tags, private edits, genre precedence and ranking. The [local results](../TESTING.md#ranking-review) include a frozen synthetic baseline, the genre union comparison and simulated provider inputs. Human relevance review, live cost measurements and production activation remain unverified.

## Coverage and relevance

- [ ] Run [read-only diagnostics](../guides/vocabulary.md#diagnose-coverage-without-writing) for the intended dataset. Separate AI and personal data. Measure alias coverage, ambiguous and unmatched labels, groups over five, overrides and records with two usable categories. Keep private labels, text, account IDs and photos out of reports.
- [ ] Sample permitted release groups across common and obscure records. Measure missing and broad-only genres, positive vote counts, groups above five and agreement with existing classifications. Review [source permissions](../METADATA.md#release-group-genres) for the intended use.
- [ ] Use human-reviewed pairs and libraries covering sparse, dense, cross-genre and obscure cases. Compare legacy scoring, normalization alone and the five-tag limit using the same candidates for both providers. Hold credit snapshots and [connection rules](../product/musicbrainz_enrichment.md) fixed.
- [ ] Compare sound eligibility separately from final results. Record precision among the first three, coverage, missed pairs, false positives and lost explanations. Review regressions and displaced albums before changing the cutoff or combined genre cap.

## Release and recovery

- [ ] Follow the [rollout guide](../guides/vocabulary.md#phase-7-verification-and-recovery). Check pending migrations 0012–0014 and runtime grants, validate and seed the reviewed dictionary, then preview, apply and verify the backfill. Retain original interpretations and personal edits.
- [ ] Measure both providers on equivalent approved fixtures. Check token usage, latency, failures and hosted cost reservations using the [measurement procedure](../guides/vocabulary.md#phase-6-rollout). Record actual results before enabling paid generation.
- [ ] Verify compatible reads, editing, explicit clears, provider changes, restoration and independent connections on the target release. Confirm retries and migration do not cause unexpected charges. Rehearse [recovery](../guides/vocabulary.md#recovery) with generation paused and legacy scoring enabled.

## Future maintenance

Consider a manual genre catalogue refresh tool that produces a reviewable candidate diff of names, aliases, merges and retirements. Reject incomplete imports and preserve existing identities. Review any proposal to supplement broad community genres with AI subgenres separately. Current community evidence takes precedence as a set.
