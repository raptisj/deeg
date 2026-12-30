# deeg for Shops

**Proposed Shops MVP — phases 1–4.** A shop keeps its existing spreadsheet, uploads it when stock changes and confirms what listeners can find. Downloads are optional. Start here because a shop can run the whole trial without connecting an external account. This is a proposed private pilot, separate from the current listener app.

| Phase | Scope | Outcome |
| --- | --- | --- |
| 1 | MVP | Read CSV and Excel files, match albums and compare updates offline. |
| 2 | MVP | A verified owner uploads, reviews, confirms and optionally downloads stock. |
| 3 | MVP | Invited listeners find Wants and related records privately. |
| 4 | MVP validation | Measure shelf accuracy, discovery and owner effort. |
| 5 | Future | Connect Discogs and reconcile removals if permitted. |
| 6 | Future | Refresh from a Google Sheet. |
| 7 | Future | Refresh from an Excel workbook on OneDrive. |
| 8 | Future | Manage individual copies and record counter sales directly in deeg. |
| 9 | Future | Print optional labels and scan QR codes. |
| 10 | Future | Evaluate reconciliation, new arrivals, similar records and public listings separately. |

## Phase 1 — Import CSV and Excel spreadsheets offline

- [ ] **1.1 Read the shop’s own file**

  Build a local preview command for CSV and Excel (.xlsx). Select one worksheet and header row. Suggest mappings from headers and show sample values for confirmation. For example, map Code to Stock ID, Band to Artist, Record to Album, Qty to Quantity and Shelf to Location. Require only artist and album title. Offer optional stock ID, format, quantity, availability and location. Ignore other columns, including prices and private notes. Keep stock IDs as text so 001 stays distinct from 1.

  Validate mapped rows with Zod. Bound file size, expanded workbook size and row count. Never execute formulas, macros or external links. Flag unsupported cells, missing values, invalid quantities and duplicate IDs by sheet, row and column. Run without network calls or database writes.

- [ ] **1.2 Count available stock and preview changes**

  Count rows, known copies and distinct artist/title pairs separately. Missing quantity means unknown. Exclude zero quantity and unavailable stock. Ask the owner to map unfamiliar status values and keep unresolved rows hidden. Without availability fields, treat rows as candidates for shelf confirmation. A Discogs-style file needs an explicit active status and excludes drafts.

  Compare against the last confirmed import for the same branch and source. Prefer a stable stock ID or exported `deeg_id`. Without IDs, match only unique normalized artist, title and format combinations. Flag duplicates, conflicting IDs and possible renames for review. Never use row position as identity or infer a sale from a missing row.

- [ ] **1.3 Match each listing to a single album**

  Normalize artist and title and compare them with albums in deeg’s local catalogue. Link a listing only when the comparison identifies one album. Put missing and ambiguous matches in separate review lists with the original text and row number. Leave the pressing unidentified even when the file contains a release ID. Only confirmed album matches can contribute to a listener’s results.

- [ ] **1.4 Test matching against the sample inventory**

  Run the [60-listing fixture](../../tests/fixtures/discogs/inventory.csv) twice without network calls or database writes. Assert that excluding two drafts leaves 58 listings, 59 copies and 57 artist/title pairs. Check for 22 distinct album matches against the development catalogue, including seven Wants. When the private reference export is available, check for 15 additional matches. Compare both runs against the [expected results](../../tests/fixtures/discogs/README.md) so changes to matching cannot silently inflate coverage.

  Repeat with equivalent CSV and XLSX fixtures. Test reordered rows and headers, leading zeros, quoted commas, accents, missing optional fields and duplicate albums. Given A, B and C, replace with changed B, unchanged C and new D. Expect one removal, one update, one unchanged and one addition. Adding D alone in add mode must retain A, B and C. Retrying either confirmed import must add nothing.

## Phase 2 — Let a verified owner share stock privately

- [ ] **2.1 Give the owner access to one branch**

  Add **Manage a shop** under **Profile** so an existing user can request access to a physical branch. Keep the request pending until an operator verifies ownership and approves it. Let the approved owner switch between **Personal** and **Shop** with the same login. Keep personal scans, Library entries and listener matches out of the shop view. Check active membership for the selected branch on every management request so revocation takes effect immediately.

- [ ] **2.2 Upload a file and review changes**

  In **Import stock**, show the selected branch and stock source. Preview the worksheet and mappings from Phase 1. Save confirmed mappings per branch and source for the next upload. Match columns by header and ask again when headers are missing or ambiguous. Discard the raw upload after parsing and expire abandoned previews. Never log file contents.

  | Owner choice | Effect on confirmation |
  | --- | --- |
  | **Add new stock** (default) | Insert new rows only. Skip unchanged rows, flag conflicts and leave absent rows untouched. |
  | **Replace full inventory** | Add, update and withdraw missing rows only for this source. Require an explicit full-file choice and review of removals. |

  Show added, changed, removed and unchanged counts with drill-down rows, excluded stock and unmatched albums. Block replacement for empty, incomplete or invalid files and unresolved identity conflicts. Require a second confirmation for unusually large removals. Cancel leaves stock unchanged. Offer **Review changes** and **Confirm stock**.

- [ ] **2.3 Choose what listeners can find in the shop**

  Start new and rematched listings hidden. Preserve manual exclusions and approved shelf details for unchanged rows. Treat imported locations as private until explicitly approved. Let the owner select matched records physically available at this branch and exclude online-only stock. Allow an optional shelf or bin description such as “Jazz, back wall” for each selection. Show a listener preview with the album, approved location and stock check time. Keep private notes, internal locations, prices and quantities out of the listener response.

- [ ] **2.4 Confirm, refresh or withdraw shared stock**

  Add **Confirm stock** to apply the reviewed changes in one transaction after rechecking membership and the preview’s source version. Reject stale previews and make repeated submissions idempotent. Keep the previous list intact if the replacement fails. Let the owner hide one listing or pause the whole branch immediately. Require a fresh confirmation before each trial session and hide results once the last check is 24 hours old. Uploading the same file again must never reset that clock.

- [ ] **2.5 Download a spreadsheet only when useful**

  Offer a blank template, current stock for the selected spreadsheet source and a correction file of unmatched rows with reasons and original row numbers. Use a standard CSV layout with stable `deeg_id` values on saved rows. The owner can keep editing their own original workbook. Explain that downloads contain mapped stock fields only and omit original formatting, formulas and ignored columns. Treat correction files as partial updates to reviewed IDs only, never full replacements.

  Test download and reimport with no unintended changes. Preserve text IDs, protect against spreadsheet formula injection and reject foreign IDs. Verify that only active owners can download and that exports exclude other branches, listener activity and restricted connected data.

- [ ] **2.6 Verify the owner workflow**

  Cover parsing and comparison with Vitest, branch isolation and rollback with PostgreSQL integration tests, and upload, mapping reuse, cancellation, confirmation, download and revoked access in Playwright. Check both file types and both import modes. Use synthetic data in automated tests.

## Phase 3 — Help listeners find records on the shelves

- [ ] **3.1 Show which Wants are in the shop**

  Add **Find records for me** to the branch page in **Discover** for invited, signed-in listeners. Match the current account’s Wants against the branch’s confirmed, unexpired selections. Show each album once, even when several copies or listings match. Include the last stock check and any approved bin location so the listener knows where to look. Test that the seven matching Wants in the development fixture appear once each when all eligible stock is shared.

- [ ] **3.2 Recommend up to three unfamiliar albums**

  Use the listener’s existing discoveries and Library to find related albums in the same eligible stock. Exclude anything already in Want, Have or History. Explain each suggestion with a specific shared musical trait or credit that the listener can recognize. For example, point out a musician who also played on a record the listener saved. Show fewer suggestions or just the Wants when there is too little evidence for a useful explanation.

- [ ] **3.3 Let listeners save a find privately**

  Put the existing **Want** action beside each unfamiliar pick. Save the album to the listener’s Library only when they choose it. Opening or browsing results must leave History and the current dig unchanged. Verify with separate owner and listener accounts that the shop cannot see personal matches or saves. This lets a listener remember a promising record even if they leave the shop without buying it.

## Phase 4 — Test the pilot before expanding it

- [ ] **4.1 Check whether 18 of 20 suggested records can be found**

  Ask the owner to confirm stock, then select 20 records from listener results. Try to locate each one using only the information shown on the phone. Record whether each miss came from a stale listing, an incorrect album match or an unclear location. Aim to find at least 18 records. Use the most common cause of failure to choose which part of the import or shelf directions to fix first.

- [ ] **4.2 Measure what listeners discover beyond their Wants**

  Invite 10–20 listeners to browse the shop before opening their matches. Ask what caught their attention during that first pass. Show their results and ask which unfamiliar picks they would explore that they had missed on their own. Aim for at least half of listeners who received unfamiliar picks to identify one such album. Count purchases separately so a worthwhile discovery still counts when the listener leaves empty-handed.

- [ ] **4.3 Time a stock refresh and choose the next trial**

  Time the first mapping separately. Then time the owner from saving a revised spreadsheet through confirming the updated list, aiming for under ten minutes. Ask whether they would repeat the trial and pay to continue. If listeners found worthwhile records and the owner can keep stock current, repeat the pilot at a second shop. If stale listings dominate, compare exports with counter sales in ticket 10.1 first. Prioritize the connector shops actually use if repeated uploads take too long. Consider direct stock management only if intake or checkout is a bottleneck.

## After the MVP

Choose these phases independently based on pilot evidence. Reuse the same mapping, validation, matching, comparison and confirmation rules across sources. Keep one authoritative source per stock list. When switching sources, reconcile overlap before activating the replacement. Never silently combine two copies of the same inventory.

For connected sources, start with owner-triggered, read-only refresh. Show the last successful check and any failure. A complete authorized refresh can suppress unavailable rows, while additions still need shelf confirmation. A failed or partial read cannot withdraw missing rows or extend freshness. Disconnect hides affected stock and clears access. Evaluate scheduling separately after measuring demand, provider limits and operational cost.

## Phase 5 — Connect Discogs

- [ ] **5.1 Verify permissions and seller access.** Follow the [Discogs experiment](discogs_inventory.md) with draft exports and check the allowed uses before connecting a seller. The offline fixture remains usable independently.
- [ ] **5.2 Refresh seller inventory.** Offer **Connect Discogs** and **Sync now**. Test sales, withdrawals, relisting and remaining copies. Keep Discogs unchanged and retain manual hide for counter sales.

## Phase 6 — Connect Google Sheets

- [ ] **6.1 Select a spreadsheet and tab.** Authorize read access, preview the selected sheet and reuse saved field mappings. Confirm the scope before the first import.
- [ ] **6.2 Check edits and removals.** Test inserted and reordered rows, zero quantity, deleted rows, renamed headers and revoked access. Pause on a missing tab or changed structure and let the owner remap.

## Phase 7 — Connect Excel through OneDrive

- [ ] **7.1 Select a workbook and worksheet or table.** Reuse the Excel upload preview and compare the same inventory from both paths.
- [ ] **7.2 Verify reliable refresh.** Test moved files, permission loss and edits during a read. Reject inconsistent snapshots and keep manual XLSX uploads available if the owner switches back.

## Phase 8 — Add phone-based inventory and checkout if needed

- [ ] **8.1 Register and number one physical copy**

  Give the owner a phone form for artist, title, format, price in euros and optional media and sleeve grades. On save, create a permanent tag and allocate a unique number within the branch. Display a number such as **#04821** for the owner to write on a price sticker. Reuse the same registration when a save is retried and never recycle a number. Two copies of the same album must remain distinguishable even when their covers look identical.

- [ ] **8.2 Find and update a copy**

  Let the owner search by sticker number, artist or title. Show the price, grade, location and availability of each matching copy. Allow the owner to correct the price, move the copy to another bin or withdraw it. Remove withdrawn copies from checkout while preserving their original numbers. This gives staff a way to resolve differences between the shelf and the inventory during a shift.

- [ ] **8.3 Turn selected imported listings into individual copies**

  Let the owner select an imported listing and confirm how many copies are physically present. Create a separate numbered tag for each confirmed copy. Keep a link to the source listing and copy number when the imported list is replaced. Skip copies already registered, including ones sold since the previous import. Test that refreshing the CSV alone creates no tags and never puts a sold record back in stock.

- [ ] **8.4 Build a basket and record a completed sale**

  Let the owner enter sticker numbers or select exact copies from search, rejecting duplicate lines. Show the basket total and allow cancellation without changing stock. After payment through the existing till, recheck every price and copy’s availability before confirmation. Record the prices paid and mark all copies sold in one transaction that can safely be retried. Verify that selling **#04821** of *Dummy* leaves **#04822** available and Discogs unchanged.

- [ ] **8.5 Return one copy from a sale**

  Let the owner open a completed sale and select the specific line being returned. Restore that copy to available stock under its original number. Preserve the price paid and record when the line was reversed. Reject a second reversal of the same line. Test a two-record sale to make sure the other copy stays sold.

- [ ] **8.6 Speed up intake with photos, barcodes and repeated fields**

  Offer cover recognition as an optional way to suggest an artist and album for the owner to confirm. When a manufacturer barcode matches multiple copies, show all candidates for selection. Keep manual entry available when recognition fails or the barcode is missing. Add **Save & next** to carry the format and section into the next registration. Prompt for price and grade again so the next copy cannot inherit the previous copy’s condition by mistake.

- [ ] **8.7 Show daily activity and export branch inventory**

  Add available stock, today’s additions and today’s sales to **Shop Home**. Count physical copies so the owner can compare the totals with the till and shelves. Reflect returns in the figures without erasing the original sale. Extend the Phase 2 stock download to include branch-managed copy numbers and sale status. Check that the export excludes other branches and all listener activity.

## Phase 9 — Add optional printed labels and QR codes

- [ ] **9.1 Open a music page from a record label**

  Give each tag an unpredictable QR link to a read-only music page that opens without signing in. Let the owner enable price and branch availability independently, with both hidden by default. Hide both details after a sale or withdrawal while keeping the music page available. Verify that opening the link never changes stock. A buyer can then revisit the album after taking the record home.

- [ ] **9.2 Print one label or a sheet of labels**

  Generate a PDF label using the copy’s existing number and QR code. Let the owner select several copies for an A4 sheet. Record which labels printed successfully so a failed print can be retried without creating new tags. Flag outdated labels after a price change. Keep handwritten numbers usable for shops that prefer to skip printing.

- [ ] **9.3 Add the exact copy to checkout by QR**

  Add a QR scanner inside authorized checkout. Resolve the tag against the current branch and check that the copy is available. Add it once to the basket and show its number and price for review. Reject sold, withdrawn, duplicate and other-branch tags. Leave the sale pending until the owner confirms payment through the usual checkout flow.

## Phase 10 — Extend the pilot where trials show a need

- [ ] **10.1 Compare Discogs listings with counter sales**

  Load a fresh export alongside the shop’s counter sales, using the owner’s existing sales records if checkout has yet to be built. Flag sold copies still listed for sale and quantities that disagree. Show the source listing and available sale details so the owner can investigate each discrepancy. Leave corrections to the owner and make no automatic Discogs changes. Use the discrepancy count to judge whether reconciliation would materially improve shelf accuracy.

- [ ] **10.2 Show new arrivals to returning listeners**

  Let the owner confirm when a record arrived at the branch. Add **New arrivals** to the shop page using only eligible stock with confirmed dates. Sort the newest arrivals first and apply the same visibility and expiry checks as personal matches. Verify that reimporting an old listing leaves its arrival date unchanged. Returning listeners can then see what changed since their previous visit.

- [ ] **10.3 Find similar records in the same shop**

  Add **Find similar records here** to an album opened in the shop context. Use the current album as the starting point for related suggestions. Limit results to other eligible albums at that branch and explain the connection to each one. Include approved shelf directions so the listener can follow up immediately. Hide the action when there are no supported matches.

- [ ] **10.4 Publish individual listings with separate consent**

  Add a public preview for listings the owner explicitly selects. Require a separate confirmation before making any listing visible outside the private pilot. Keep all other stock and personal matches private. Let the owner withdraw a single public listing immediately without pausing the rest. Verify from a signed-out browser that private, withdrawn and expired stock remains hidden.
