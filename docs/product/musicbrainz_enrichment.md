# MusicBrainz credits and connections

**Purpose.** Show who played on a record and help listeners find the same people or compositions in their own History and Library. These optional features default to off. They work independently of AI interpretation.

## What the listener sees

When available, expand **Album credits** on an album page for the tracklist, performers and producers. Follow the MusicBrainz source link to check the reference edition. Credits can differ between releases. The selected edition supplies evidence for the album and does not identify the listener’s pressing.

**Related discoveries** can explain a match with shared credits and links to both sources. For example, two albums with different headline artists may share a drummer and bassist. A shared instrument label alone says nothing about whether the same people played.

## Three independent rollout decisions

| Setting | Effect when enabled |
| --- | --- |
| `MUSICBRAINZ_CREDITS_FETCH` | Visiting a visible album page, including a Library-only album, can refresh its shared metadata. |
| `MUSICBRAINZ_CREDITS_DISPLAY` | Show saved credits and add factual reasons to existing sound matches without changing scores or order. Works with fetching off. |
| `MUSICBRAINZ_CONNECTIONS` | With display enabled, admit qualifying albums even when either album lacks sound insights. |

## When a connection qualifies

Use fresh, complete evidence from eligible releases. Match MusicBrainz identities and roles. Count each person once. Require two shared performers, a performer and a different shared producer, or the same composition on distinct recordings by different credited artists. Generic credits, shared headline artists alone, overlapping recordings and compilation-only overlap cannot establish a connection.

Keep the first two [sound matches](controlled_vocabulary.md#how-sound-matches-work) when available. A qualifying connection can take the third spot. Fill remaining places with eligible results, combining reasons for the same album. With no sound matches, up to three connections can appear. Rank connections by shared people capped at three, shared works capped at two, recency and album ID.

## Evidence and failure behavior

Verification retains artist identifiers. Credit requests happen separately from scanning. The app checks official releases against title and date, compares ordered recordings across discs and rechecks the selected edition. Conflicting or incomplete edition evidence can leave credits unavailable.

A successful snapshot normally becomes eligible for refresh after 30 days. Empty or ambiguous results wait seven days. Transient errors back off and can leave the last good credits visible with a stale notice. Ambiguous or mismatched sources suppress display. A complete empty result clears obsolete evidence.

Ranking uses local data, makes no AI calls and only considers the signed-in person’s records. Shared catalog facts carry no personal scan history. Missing credit evidence leaves sound matching available.

See [edition and retry rules](../METADATA.md#optional-musicbrainz-credits), [configuration](../SETUP.md#optional-album-credits), [tests](../TESTING.md#related-discoveries) and [rollout decisions](../plans/musicbrainz_enrichment.md).
