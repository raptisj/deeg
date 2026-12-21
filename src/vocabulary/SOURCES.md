# deeg vocabulary sources

Version `0.1.0` is the first review snapshot, dated 21 December 2026. It contains 2,698 canonical entries and 1,092 alternate labels. Inclusion in this snapshot does not approve automatic rewriting of historical interpretations.

Version `0.2.0` is a draft comparison candidate dated 21 December 2026. It contains 2,732 entries and 1,196 aliases. The 14 new moods include Gentle, Pastoral and Intense. The 20 new characteristics include Walking bass, Complex harmonies and Collective improvisation. The revision adds 36 mood aliases, 56 characteristic aliases and 12 instrument aliases, including British spellings for Cozy and Mesmerizing. Genre files and canonical instruments are unchanged. Existing keys are preserved. The approval of Drums for Drum kit is a resolver rule shared by both versions.

The [0.1.0 archive](history/0.1.0/manifest.json) preserves the original manifest and the three files changed since that version. Shared genre files are verified against the archived checksums. Before editing a shared file, copy its original bytes into each archive that still depends on it. See [comparison instructions](../../docs/guides/vocabulary.md#compare-a-candidate-before-seeding).

## Sources and selection

| File | Selection and provenance |
| --- | --- |
| [genres.json](genres.json) | All 2,232 names and MBIDs from the [MusicBrainz genre catalogue](https://musicbrainz.org/doc/MusicBrainz_API), including 22 disambiguation notes. Keep upstream spelling and use one flat dictionary for genres and subgenres. |
| [genre-aliases.json](genre-aliases.json) | 962 entries from the [16 December 2026 core export](https://data.metabrainz.org/pub/musicbrainz/data/fullexport/20261216-002810/), plus three existing [deeg spellings](../../drizzle/0006_shared_tags.sql) absent from the export. These are “shoe gaze”, “shoe-gaze” and “dream-pop”. |
| [moods.json](moods.json) | 120 independently curated descriptions of emotional character. The revision combines near-synonyms and adds listening impressions such as mellow and surreal. |
| [characteristics.json](characteristics.json) | 200 independently curated musical descriptors. The revision expands production, texture and vocal techniques and reduces track-specific details. |
| [instrumentation.json](instrumentation.json) | 180 independently selected instruments, ensembles and sound sources across traditions. The [MusicBrainz instrument list](https://musicbrainz.org/instruments) informed the selection. No instrument IDs, descriptions or performance credits were imported. |

The three curated lists contain 231 inline aliases. Families organize review only. They imply neither a hierarchy nor similarity. Curated entries follow the [project licence](../../LICENSE). No private interpretations or user labels are sources for these files.

MusicBrainz publishes [core catalogue data under CC0](https://musicbrainz.org/doc/MusicBrainz_Database#Licensing). Community assignments of genres to albums are supplementary data under CC BY-NC-SA 3.0 and are excluded. Review hosted access, storage, attribution, redistribution and provider sharing separately before using album associations. See [metadata guidance](../../docs/METADATA.md).

## Retrieval and reconciliation

On 21 December 2026 the catalogue was retrieved in 23 pages of up to 100 entries with a minimum 2.2-second pause between page requests and longer waits on retries. The live pages omitted aliases. The core archive supplied the genre, genre_alias and genre_alias_type tables. Joining by the archive's internal genre key and then checking the MBID against the live catalogue confirmed identical names and IDs for all 2,232 genres.

Of 975 upstream alias rows, 12 repeated their own canonical name after normalization. One assigned “merseybeat” to “beat music” even though “merseybeat” has its own MBID. The independent genre takes precedence. The remaining 962 upstream entries comprise 873 names, 80 search hints and nine untyped aliases. Preserve the kind and provenance of each mapping.

## Alias review and proposed matching rules

Normalize to Unicode NFC, trim, collapse whitespace and lowercase within the relevant category. Preserve punctuation, accents and word boundaries. All 3,928 category and label combinations are unique under these rules. A more aggressive comparison that removes separators, punctuation and combining marks collapses two distinct pairs, “hyper techno” and “hypertechno”, and “kaseko” and “kasékò”.

- Prefer exact canonical names. Accept individually reviewed spelling variants such as “hip-hop” for “hip hop” and “synth” for “Synthesizer”.
- Keep the 80 search hints and nine untyped aliases available for search only pending review. An explicit selection can resolve to the displayed canonical entry.
- Review semantic substitutions before automatic mapping. Examples include “rap” to “hip hop”, “post-disco” to “boogie” and “Sarcastic” to “Sardonic”. A unique destination does not establish equivalence in every context.
- Phase 3.1 approves the existing “Drums” alias for “Drum kit” in historical matching. [Coverage diagnostics](../../docs/guides/vocabulary.md#diagnose-coverage-without-writing) evaluate suggestions separately without changing the dictionary.
- Preserve unmatched originals and explicit personal changes. Never infer tags from credits or publish private labels. Structural checks covered every entry. Semantic review was selective.

## Snapshot integrity and updates

[manifest.json](manifest.json) records SHA-256 digests of the exact bytes of the five data files, including final newlines. The manifest and these notes are excluded from the checksums. From the repository root, compare the output of the following command against the manifest.

```sh
shasum -a 256 src/vocabulary/{genres,genre-aliases,moods,characteristics,instrumentation}.json
```

For future snapshots, check the page count, total and unique MBIDs, verify alias targets and normalization collisions, and review additions, renames, merges and retirements. Preserve stable IDs. Record the new source dates and changes, increment the version and recompute all checksums before publishing a revision. Use the [synchronization guide](../../docs/guides/vocabulary.md) to stage a reviewed snapshot. Application integration and historical mapping remain separate.
