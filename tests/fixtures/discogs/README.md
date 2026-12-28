# Discogs-style shop inventory

Use [inventory.csv](inventory.csv) offline to test importing a shop snapshot into deeg. **Do not upload it to Discogs or resolve its IDs against a live service.** All IDs, prices (assume EUR), grades, locations, notes and stock are fictional. The sample combines [deeg's development catalogue](../../../scripts/dev-catalog.mts), one invented record, 19 additional albums and 15 artist/title pairs from the production album export. No database IDs or user activity are included.

[Discogs' inventory CSV guide](https://support.discogs.com/hc/en-us/articles/360007622373-Import-and-Export-Your-Inventory-CSV) documents listing inputs, grades and statuses. This is a mock enriched with listing ID, artist, title and format for offline matching. Verify export headers and status spelling against a consenting seller's export before implementing an importer. A minimal listing upload may lack artist and title altogether.

## Expected results

For this test only, assume every FOR_SALE row represents confirmed in-store stock. A real marketplace listing alone cannot establish branch availability. Match artist and title exactly to test album overlap, without inferring a pressing. Compare with the [populated development account](../../../scripts/seed-dev.mts).

| Check | Expected |
| --- | --- |
| Input | 60 distinct listings, 2 drafts excluded |
| Active inventory | 58 listings, 59 physical copies, 57 distinct artist/title pairs |
| Production export | TEST-027 through TEST-041 match 15 albums exactly by artist and title. These are absent from the development seed. |
| Development matches | 22 distinct albums, including 7 Want, 5 Have and 10 outside the Library |
| Manual review | 20 pairs fall outside both reference sets, including TEST-024 with quoted punctuation |
| Copies | TEST-002 and TEST-025 share a release with different grades and prices. TEST-006 represents two copies. |
| Drafts | Exclude Untrue entirely. Keep the active Mezzanine despite its second listing being a draft. |
| Replay | Reimporting the snapshot for the same shop should add zero copies. Keep private notes out of listener results. |

These are fixture expectations. No live import or recommendation service is required.
