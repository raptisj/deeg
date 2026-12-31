# AI and similarity

## Recognition

- OpenAI or Gemini suggests an artist and album from the cover. Only a catalog-verified match can save automatically. Users can confirm private details without a match. Both providers distinguish unrelated images, unclear photos and unrecognized covers. Only a plausible match can include candidates. Unrelated images require a new photo before the user can save a scan.
- The `identify_v5` prompt accepts text-only back covers and uses track sequences, artwork, small print and catalog codes together. It asks for low or medium confidence when the artist or title is inferred. It asks both providers for a shorter artist/title pair on the first candidate when guest credits or edition text can be removed. Otherwise the hint is null. It uses the same recognition request. The server validates the hint and keeps it separate from verified facts. Earlier scans without hints remain readable.
- Home uses the account default for new scans. Retries keep the original provider. Album insights use the account default.

## Insights

- Opening an album in History or Library requests missing insights from verified or user-confirmed details. Provisional inputs carry a null release-group ID and additional instructions to abstain on uncertain credits, dates, history and tags. These results are stored as `provisional_v1`. After verification, an explicit refresh can generate a verified interpretation when no personal edits would be displaced. Keep the generation source in the response metadata. Omit the provider name from the Genre heading. Never claim audio analysis or send Spotify content to AI.
- Reuse saved insights within the same account, album, selected provider and configured model. Cached results remain readable without a working key. New generation uses `enrich_v2`. Both SDKs use the same [instructions and compact lists](../src/server/ai/enrichment.mts) and a five-item schema for each of the five sections. The twelve-item reader remains for saved history.
- The [repository](../src/server/repositories/insights.ts) considers the current prompt and explicitly reviewed compatible prompts. The compatible historical prompt is `enrich_v1`. Before changing the generator, review compatibility again. Unknown versions and ownerless rows remain inaccessible.
- Prefer a personal version, then the current prompt, then the most recently created compatible record. Break ties by ascending record UUID. Album details, edit, restore, generation and Related discoveries use the same selection. Restore clears the selected edit and repeats selection.
- Check for compatible saved content before reserving usage or contacting a provider. Missing or stale vocabulary data does not invalidate a saved interpretation. Malformed saved content blocks paid replacement. A verified search or Library item grants the same insight access as a confirmed photo scan.
- Both prompts share the same automatic request identity. Reloading after a failed or uncertain attempt cannot trigger another charge. A new attempt requires **Retry insights**.

When `AI_ENRICHMENT_PAUSED=true`, a compatible cache hit is still returned. A miss stops before a new enrichment reservation, including manual retries. Identification is independent.

### Controlled enrichment

Before reserving usage, read active mood, characteristic and instrument labels from PostgreSQL. Each group must be populated. With 0.2.0 the compact JSON has 120 moods, 200 characteristics and 180 instruments. It accompanies the verified release-group metadata. The [community genre policy](METADATA.md#release-group-genres) keeps album assignments local. The full genre catalogue, family descriptions, aliases, personal edits and historical labels also stay local.

Ask for the strongest two or three supported tags per field and permit empty arrays. Keep summary and context free-form. Validate the structured response and its provenance, then match names, keys and approved aliases locally, including fallback genres. Retain the first occurrence of each supported identity in relevance order. Omit unsupported and ambiguous labels. A malformed response or a sixth entry fails the attempt. The usage ledger records failed attempts with available token counts. See [pre-deployment measurements](guides/vocabulary.md#phase-6-rollout).

## Billing

- Use the selected provider and billing mode. Stop if the personal key fails. Never switch automatically.
- Count each hosted scan once per UTC day, including insights for that scan. Verification is free. For an album without a photo scan, reserve one daily slot for hosted generation against the verified search or Library item. Reuse that slot on same-day retries and reserve the cost of each new call. Deleting history does not restore quota.
- Reserve the maximum cost of each provider call against the shared daily budget. Replace it with the estimated cost when available. Unknown costs retain the full reservation for the day. Duplicate requests and cache hits incur no additional charge.

## Similarity

- Compare saved insights from the account’s history and library, using personal edits when available. No provider call is needed.
- Use the same [genre source priority](METADATA.md#release-group-genres) on both sides of each match. For all five sections, use up to five distinct active mappings in stored order. Use the matching backfill row when present or resolve the full saved fields against the active dictionary with the same [alias rules](../src/lib/vocabulary-match.mts). Unmapped labels remain readable and contribute no score. Community genres replace both genre sections when selected. The runtime ranker compares active dictionary UUIDs. It explains overlap with the displayed labels. The genre category uses the distinct union of both sections, up to ten identities. Independent credit or work connections can remain after an edit removes the sound match. Such results drop the unsupported sound reasons.

- Multiply each category’s weight by the fraction of distinct tags shared across both albums. Genres and subgenres together carry 30 points, moods 25, musical characteristics 20 and instrumentation 10. Add 5 for matching artist credits. Release dates have no effect on similarity.
- Require overlap in at least two tag categories and a [provisional minimum of 33 points](TESTING.md#related-discoveries). Show up to three distinct matches, excluding the current album. Rank by score, then most recent scan or save, then album ID. Explain each match using shared evidence.

For [rollback](guides/vocabulary.md#recovery), `VOCABULARY_LEGACY_SCORING=true` switches both sound profiles to full saved labels and legacy aliases. The same owner, compatible version, edits and independent connection rules still apply.

### Optional musical connections

[Credit display](SETUP.md#optional-album-credits) adds factual reasons without changing sound scores. When expanded connections are enabled, preserve the first two sound matches and consider a qualifying connection for the next spot. With fewer sound matches, fill available places with eligible connections. Compare distinct performer IDs, or a performer and a different producer, or a work on distinct recordings by different credited artists. Exclude overlapping recordings, shared headline artists from person counts and generic credits. Rank by shared people capped at three, works capped at two, recency and album ID. Use local records without generating insights. A pair can have both kinds of evidence.
