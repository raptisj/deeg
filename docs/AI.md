# AI and similarity

## Recognition

- OpenAI or Gemini suggests an artist and album from the cover. Verify the match with MusicBrainz before saving. Both providers distinguish unrelated images, unclear photos and unrecognized covers. Only a plausible match can include candidates. Unrelated images require a new photo before the user can save a scan.
- Discover uses the account default for new scans. Retries keep the original provider. Album insights use the account default.

## Insights

- Opening a scanned album requests missing insights from verified metadata. Label the result as AI interpretation. Never claim audio analysis or send Spotify content to AI.
- Reuse insights only for the same account, album, provider, model and prompt version. Cached results remain readable without a working key.
- Reloading after a failed request cannot trigger another charge. A new attempt requires **Retry insights**.

## Billing

- Use the selected provider and billing mode. Stop if the personal key fails. Never switch automatically.
- Count each hosted scan once per UTC day, including insights for that scan. Deleting history does not restore quota.
- Reserve the maximum cost of each provider call against the shared daily budget. Replace it with the estimated cost when available. Unknown costs retain the full reservation for the day. Duplicate requests and cache hits incur no additional charge.

## Similarity

- Compare saved insights from the account’s history and library, using personal edits when available. No provider call is needed.
- Multiply each category’s weight by the fraction of distinct tags shared across both albums. Genres and subgenres together carry 30 points, moods 25, musical characteristics 20 and instrumentation 10. Add 10 for a matching release decade and 5 for matching artist credits.
- Require overlap in at least two tag categories and a [provisional minimum of 33 points](TESTING.md#related-discoveries). Show up to three distinct matches, excluding the current album. Rank by score, then most recent scan or save, then album ID. Explain each match using shared evidence.

### Optional musical connections

[Credit display](SETUP.md#optional-album-credits) adds factual reasons without changing sound scores. When expanded connections are enabled, preserve the first two sound matches and consider a qualifying connection for the next spot. With fewer sound matches, fill available places with eligible connections. Compare distinct performer IDs, or a performer and a different producer, or a work on distinct recordings by different credited artists. Exclude overlapping recordings, shared headline artists from person counts and generic credits. Rank by shared people capped at three, works capped at two, recency and album ID. Use local records without generating insights. A pair can have both kinds of evidence.
