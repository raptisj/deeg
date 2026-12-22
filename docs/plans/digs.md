# Automatic digs follow-up

**First release implemented.** See the [product brief](../product/digs.md) for capture-time grouping, navigation, corrections and counts. No further feature is committed.

## Remaining browser checks

[Existing scenarios](../TESTING.md#automatic-digs) cover individual paths. Verify these combinations together before closing the original acceptance checklist.

- [ ] In Playwright, follow a first scan through expiry and reopen the dig from History. Include a shop switch before scanning, an unassigned dig and two same-day visits. Verify mobile navigation, artwork fallback, album return position and existing History search.
- [ ] Verify Recent digs is hidden during a first-ever dig. On expiry or a confirmed scan at another branch, the previous dig appears first. With four completed digs and one current, only the latest three completed digs appear.
- [ ] Verify both Home archive links select the correct History view. Open a dig from each entry point, follow album and shop links and return. Check the mosaic with fewer than four covers and the date-only title for unassigned digs.

## Later exploration

Observe whether diggers use the cover row to relocate a record, revisit visits at home, and recognise the inferred boundaries. If useful, let them expand **In this dig** to browse recurring labels, shared credits, release periods, musical tags and previous encounters. Distinguish documented metadata from interpreted tags.

Defer naming, notes, manual splitting or merging and persistent dig IDs until there is evidence people need them. Leave out prompts, recommendations, rankings and automatic taste conclusions. A scan alone says nothing about whether the person liked the record.
