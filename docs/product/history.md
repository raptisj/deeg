# History and scan corrections

**Purpose.** Find a specific encounter, including repeat scans of the same record. History answers “Which records did I find?” [Library](library.md) answers “Which albums did I choose to keep?”

## Find a scan

Open **Profile → History** or **View history** from Home. **All** lists confirmed scans and verified searches newest first. **Digs** groups photo scans and shop-assigned searches into [visits](digs.md). Returning to All resumes the submitted search. Home’s recent scans exclude scans already shown in the current dig.

- A confirmed cover appears at the time it was photographed or selected. Older entries and invalid capture times use confirmation time. A [saved cover](saved_covers.md) confirmed this evening can therefore appear among this morning’s scans.
- From Home, search by artist or album and choose **Verify**. The album appears as **Verified by search** even if you skip adding it to your Library. **Delete search** removes just that encounter. Choose **Edit shop** to include the discovery in a shop visit. Clearing the shop removes the search from Digs and keeps it in History.
- Search for part of an artist name or album title, ignoring case. **Clear** returns to the full list. Search covers this account’s completed scans and verified searches. Pending, failed and unconfirmed attempts stay outside History.
- Open a row to see [album details](album_details.md). The same album may appear many times, each with its own time and optional branch. An empty list can mean there are no confirmations yet or that the current search has no matches.

## Change one encounter

| Action | Effect |
| --- | --- |
| **Edit shop** | Add, replace or remove the branch on that scan. The active shop for the next cover and the album’s Library status stay the same. |
| **Delete scan → Cancel** | Keep the entry. |
| **Delete scan → Confirm delete** | Remove that encounter. Other scans, Library status and hosted usage remain. |

A correction or deletion can change recent shops, counts and visit boundaries. For example, two scans at the same shop an hour apart form separate digs if you scanned at another branch in between. Deleting that intervening scan merges the visits. Deleting the last scan removes the encounter section on the album. A verified search or Library entry keeps the album accessible. Removing all History and Library entries for the album makes the old link unavailable.

## Resume a long list

History and Library load 20 results at a time. The count shows visible and total matching entries. Use **Load more** for the next batch or **Back to top** to return to the heading. Submitting a new search or changing a filter starts again at the first batch.

The URL retains the submitted query, applicable filter and number of batches loaded. The browser history keeps the scroll position for return navigation. A copied URL can expose the search words. Anyone opening it sees results from their own signed-in account only.

See [list API](../API.md#history-and-library), [ordering and filtering](../../src/server/repositories/discovery.ts), [account isolation tests](../../tests/integration/discovery-scenarios.ts) and [navigation tests](../../tests/e2e/discovery.spec.ts).
