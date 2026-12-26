# Controlled vocabulary and sound matches

**Purpose.** Give musical descriptions consistent labels across OpenAI, Gemini and personal edits so listeners can understand why two albums appear together. The description and context remain free text. Tags describe an interpretation, while [performance credits](musicbrainz_enrichment.md) document a recording.

## Read and edit an interpretation

Opening an album in History or Library can request missing insights from the default provider and incur charges. The app first looks for a compatible private interpretation for the same album, provider and model. Personal edits take priority, then the current prompt, then the newest compatible version. A photo is unnecessary for generation. A failed automatic attempt requires an explicit retry.

**About the sound** has five groups with up to five current selections each. They cover genres, subgenres, moods, musical characteristics and instrumentation. Expand a group on small screens to see more than the first three.

- In **Edit**, search by name or alias. Tap a result or use arrow keys and Enter. **Load more** continues the search. Typing, pasting or leaving the field cannot create a tag. Remove a selection to make room at five.
- Historical interpretations may contain extra or unfamiliar labels. Editing prose preserves them. Use **Replace with up to five selections** to change a historical group or **Keep saved values** to cancel replacement.
- **Restore original insights** discards the selected personal edit after confirmation. The app selects the preferred saved interpretation again and reapplies automatic genre selection.

## Which genres appear?

| Priority | Source and behavior |
| --- | --- |
| 1 | **Your selection** overrides both genre fields, including when deliberately cleared. Editing prose alone leaves automatic selection intact. |
| 2 | **MusicBrainz** supplies up to five supported community genres with positive counts, ordered by support and then identifier. This replaces both AI genre fields. Expand **Sources** and follow the MusicBrainz link to view the release group. |
| 3 | When community evidence is unavailable, the app uses the saved AI genres and subgenres. |

The providers receive the same active mood, characteristic and instrument lists with album metadata. Community genre assignments, historical labels and private edits stay local to deeg. The server validates generated labels and resolves aliases. New edits require active IDs in the correct group. Historical labels without a mapping remain readable and earn no points. Updating the dictionary does not trigger paid regeneration.

## How sound matches work

Compare other albums in this account’s History and Library using compatible interpretations and current edits. In each category, divide the number of shared identities by the number of distinct identities across both albums, then multiply by the weight.

| Category | Maximum points |
| --- | ---: |
| Genres and subgenres combined, up to ten distinct identities per album | 30 |
| Moods | 25 |
| Musical characteristics | 20 |
| Instrumentation | 10 |
| Same release decade | 10 |
| Matching artist credits | 5 |

For example, one shared genre out of two distinct genres earns 15 points. Identical nonempty moods add 25. Together they reach 40 and satisfy the two-category rule. Artist and decade bonuses cannot substitute for a second tag category.

A sound match needs at least two overlapping tag categories and a provisional score of 33 or more. Break ties by latest scan or save, then album ID. Show up to three distinct albums with shared labels. Recompute from local records without a provider request. If an edit removes a sound match, an independently qualifying musical connection can remain with only its supported reasons.

See [AI and billing](../AI.md), [genre evidence](../METADATA.md#release-group-genres), [dictionary operations and recovery](../guides/vocabulary.md), [ranking tests](../TESTING.md#ranking-review) and [remaining evaluation](../plans/controlled_vocabulary.md).
