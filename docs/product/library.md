# Library, Want and Have

**Purpose.** Keep one private entry per album across visits. **Want** means save for later. **Have** records the listener’s own choice for that album. A repeat scan leaves the choice intact.

## Save or change an album

Open [album details](album_details.md) and choose **+**. Pick **Want** or **Have**. The selected status appears when you return to that album. An album can have only one status at a time. Confirming a scan or verifying a search adds it to [History](history.md). In Home search results, choose **Add** after verification to save the album to your Library.

| Where you are | Available action |
| --- | --- |
| **Library → All** or album details | Open the current status to change it, remove the entry or cancel. |
| **Want** | Choose **I have this**. The album moves to Have and leaves the filtered view. Use **Undo** in the notification to move it back. |
| **Have** | Open **…** to change the status or remove the entry. |

Changing status preserves the original save date. Repeated saves cannot create duplicate entries. Removing an album from Library keeps its confirmed scans. If the last scan was already deleted, removing the Library entry also ends access to that album.

## Browse and return

Library opens on **All**, newest saves first. Choose **Want** or **Have** and search within the filter by artist or album title. Clear the query or return to All if an album seems missing. [List navigation](history.md#resume-a-long-list) preserves searches, filters and loaded batches when returning from an album. Earlier bookmarks appear as Want. Old links to `/bookmarks` open `/library`.

Where available, a card shows the latest branch associated with the album and the count of other branches. A newer unassigned scan does not erase the previous shop. Opening the album reveals its encounters.

## One choice across past visits

Suppose you scan a record twice on Saturday, mark it Want and scan it again on Sunday at the same branch. History has three scans. Library has one entry. Each [dig](digs.md) shows that album once under Want. The [shop’s Want view](record_shops.md#return-to-a-branch) shows it only under Sunday’s visit.

Move it to Have and the current counts and filters change across those visits. The three scans keep their original dates and shops. The updated Library status is available on other signed-in devices.

See [Library API](../API.md#history-and-library), [status controls](../../src/features/discovery/library-button.tsx), [integration scenarios](../../tests/integration/discovery-scenarios.ts) and [browser tests](../../tests/e2e/discovery.spec.ts).
