# Automatic digs

**Purpose.** Find a record scanned minutes ago or revisit an afternoon months later. A dig is a visit inferred from one account’s confirmed scans across devices. There is no start or stop action.

## How visits form

Order confirmed scans by capture time, using confirmation time when capture time is unavailable. Scan ID breaks ties. The first scan starts a visit. Compare each following scan with the preceding one before applying any search, filter or pagination.

| Change | Result |
| --- | --- |
| Same branch, or both unassigned, less than two hours apart | Continue the visit, even across midnight |
| Different branch, including a change to or from no shop | Start another visit |
| Gap of exactly two hours or longer | Start another visit |
| Choose a shop, take a photo or save a cover without confirmation | Leave visits unchanged |

For example, covers taken at A at 10:00, B at 10:30 and A at 11:00 form three digs, even if confirmed in reverse order that evening. Deleting the B scan joins the two A scans. Filtering for A alone still shows two visits while the B scan exists.

## Find a visit

- **Home** shows the latest visit as **Current dig** until two hours after its last confirmed cover’s capture time. Browse its latest 20 scans or open the heading. The active shop applies to the next cover and can differ from this visit.
- **Recent scans** shows up to three scans outside the current dig. **Recent digs** shows up to three completed visits with previews of up to four covers. The last capture sets the end time.
- **History → Digs** includes current and completed visits. Return to **All** to resume a search. Shop profiles and album encounters also link to a visit. Unassigned visits use the local date as their title.

## Read the counts

History and the detail page show one time for a single entry and a time range for multiple entries. The detail page also shows total scans, distinct albums and current Want and Have counts. **All** includes repeats and shows Library badges in grid and list views. Choose **List** for scan times. Each status filter shows an album once at its latest scan in this visit and hides the redundant badge. A shop’s **Want** filter instead deduplicates across the whole branch.

Changing Library status updates past counts without moving scans. Late confirmations, shop corrections and deletions can split or combine visits. Links use a scan as an anchor. An existing anchor resolves to its current visit. A deleted or inaccessible anchor returns 404. Browsing digs uses no AI or scan allowance.

See [API and pagination](../API.md#digs), [grouping query](../../src/server/repositories/digs.ts), [tests](../TESTING.md#automatic-digs) and [remaining checks](../plans/digs.md).
