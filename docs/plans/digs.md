# Automatic digs

**Status** — First release implemented locally. See the [product flows](../PRODUCT.md#digs), [API](../API.md#digs) and [test coverage](../TESTING.md#automatic-digs).

## Goal

Let someone find the record they scanned ten minutes ago and revisit the whole afternoon months later. Keep scanning unchanged. A dig appears automatically, grows with each confirmed scan and stays available in History after the person leaves.

Use **Current dig** and **Digs** in the interface. Enhance the existing shop groups and add one shared detail page reachable from Home, a shop or History. Keep the main navigation unchanged.

## First release

| Surface | Behaviour |
| --- | --- |
| [Home](../../src/app/(dashboard)/home/page.tsx) | Keep the scanner first. Show **Current dig** below it with the branch if known, local start time, scan count and a horizontally scrollable row of the latest 20 covers, newest first. Tap a cover for the album or the heading for the whole dig. |
| Recent scans | Keep up to three recent scans outside the current dig. When no dig is current, show the latest three scans overall. Keep the link to **History → Scans** accessible even when the row is empty. |
| Recent digs | Below Recent scans, show up to three completed digs, newest first. Exclude the current dig and hide the section when there are no completed digs. Each card shows a compact 2×2 mosaic of up to four album covers, branch, local date and scan count. For digs without a shop, use the date as the title and show the start time. |
| [Shop](../../src/features/shops/directory.tsx) | Within **Your discoveries here**, keep local date headings and show each visit separately with times, counts and a cover preview. Mark the current visit. Keep **All** and **Want** and direct album links. |
| [History](../../src/features/discovery/library.tsx) | Default to **Scans** with existing search, editing and deletion. Add **Digs** for a newest-first archive across all branches, including digs without a shop. Keep search in Scans for this release. Preserve the query when switching back. |
| Dig detail | Show branch or date as the title, local time range, total scans, distinct albums and distinct albums currently on Want. Default to a cover grid with artist and title. Offer a compact list with scan times and **All / Want** filters. Return from an album to the same view, loaded results and position. |

Use the same visit preview on shop pages and in History. Show up to four covers and the remaining count. Use existing artwork settings and accessible fallbacks. A single scan is a valid dig. No one needs to start, name, finish or archive anything.

## Navigation

- On Home, tap a **Recent digs** card anywhere, including its mosaic, to open that visit directly. **All** opens **History → Digs**.
- The **Current dig** heading, shop visit headings and History dig cards all open the same dig detail page. Back returns to the originating view and scroll position.
- On dig detail, tap an album to open its details. Tap the branch name to open the shop page or **More digs at [shop]** to jump to **Your discoveries here** for that branch. Omit both shop links for digs without a shop.

## Which scans belong together?

Use the signed-in account's complete sequence of confirmed scans, ordered by `scannedAt` then scan ID ascending. The [scan repository](../../src/server/repositories/scans.ts) sets this timestamp on successful identification or confirmation. Use elapsed time for grouping and local dates only for display.

1. The first scan starts a dig.
2. Start another dig when the branch changes or the gap from the preceding scan is **at least two hours**. Two unassigned scans have the same shop context. Moving between a branch and no shop counts as a change.
3. Otherwise extend the dig. There is no maximum duration. Midnight, closing the app and switching devices do not split it.
4. Only the latest dig can be current, and only while its last scan is less than two hours old. Show “Now” while current. Once inactive, show the last scan time as the end. Include both dates when a dig spans midnight and group it under the start date.
5. Browsing, selecting a shop and unsuccessful or pending scans have no effect. A restored cover keeps its existing attribution rules and joins the timeline when confirmed.

**Keep the shop picker independent.** Its [browser selection](../../src/features/shops/active-shop.tsx) can change before another scan occurs. The scanner shows the selected destination for the next cover. Current dig always names the branch of the latest confirmed scan. Never reassign a cover based on the inferred dig.

| Example timeline | Expected result |
| --- | --- |
| Same shop at 10:00, 11:45, 13:15 and 14:45 | One dig lasting 4h 45m. At 16:45 it moves from Current dig to the top of Recent digs and remains in the archive with an end time of 14:45. |
| Same shop at 10:00 and 12:00 | Two visits under one date. |
| A at 10:00, B at 10:20, A at 10:40 | Three digs. Shop A shows two visits even though its scans were only 40 minutes apart. |
| No shop at 23:40 and 00:15 | One dig visible in History across midnight. |
| Same shop at 10:00, 11:30 and 13:00, then delete the middle scan | The remaining scans form two digs. |

Two hours is a starting assumption. Short return visits to the same shop may merge and long pauses may split a visit. Check examples with diggers before tuning the threshold. Inferred visits describe scan activity, never actual time spent in a shop.

## Counts, filters and corrections

- **Group before filtering or paginating.** A scan hidden by a shop filter or Want filter can still separate two visits. Page the archive by complete dig summaries and page records within a dig independently.
- **All** includes repeat scans. Count unique albums by album ID. Want reflects current Library state, so changing it updates past views without moving scans.
- **Shop Want** preserves the [existing rule](../API.md) of one result per wanted album at its latest scan in that branch. Place that result in its original dig and omit empty previews. **Dig Want** shows each wanted album once at its latest scan within that dig. A wanted album can therefore appear in the detail of several visits. Label filtered preview counts separately from whole-dig totals.
- Recompute after deletion or shop correction. Visits may split or merge. Preserve all existing Library, quota and scan ownership rules. Historical scans without shop attribution stay unassigned.

## Implementation sequence

1. **Define and test grouping.** Add a shared server-side read model alongside the [discovery repository](../../src/server/repositories/discovery.ts). Scope to the authenticated account before comparing adjacent rows. In PostgreSQL, use the previous timestamp and a null-safe shop comparison to mark boundaries, then a running sum to group rows. Never expose the running number as a permanent ID.
2. **Expose private reads.** Follow the existing [service and route boundaries](../ARCHITECTURE.md). Support Current dig, Recent scans and Recent digs from the same timeline, paginated summaries with optional branch filtering, and paginated detail. Use an owned scan ID as a link anchor, initially the first scan in the dig. Resolve its current group on each read. For a deleted, unknown or inaccessible anchor, show the same unavailable state with a return to History. Validate identifiers, filters and cursors with Zod. Never accept an account ID from the browser.
3. **Build shared detail and previews.** Reuse album thumbnails, links and list navigation. Load only preview artwork for summaries. Preserve back navigation, display mode and filters. Check long digs and large histories for query cost, duplicate rows and incomplete pages before considering indexes or stored sessions.
4. **Integrate Home.** Select the three latest completed digs after excluding the current one. Refresh all three sections together after successful confirmation, on return to the foreground and at the server-provided inactivity deadline. Recheck current data at expiry in case another device extended the dig. Keep the scanner usable if the summary fails. No background archival job is needed.
5. **Integrate shop and History.** Reuse summaries, keep existing Scans links working and refresh affected views after shop edits, deletions and Library changes. Verify old scans appear without a backfill.
6. **Document shipped behaviour.** Update PRODUCT, API and TESTING when implemented. Record database changes only if needed. This release adds no table, migration, external service, AI request or photo retention.

## Acceptance checks

- [x] Vitest covers gaps just below, exactly at and above two hours, long continuous visits, equal timestamps, midnight, daylight saving changes, unassigned scans and A → B → A.
- [x] PostgreSQL integration tests cover repeats, current Want changes, branch-wide deduplication, corrections, deleted anchors, inactive branches, late confirmations, pagination across long visits and account isolation. Reject malformed inputs and unauthenticated reads.
- [ ] Playwright covers first scan through expiry and reopening from History, switching shop before scanning, a no-shop dig, and two same-day visits. Verify mobile navigation, artwork fallback, album return position and existing History search.
- [ ] Verify Recent digs is hidden during a first-ever dig. On expiry or a confirmed scan at another branch, the previous dig appears first. With four completed digs and one current, only the latest three completed digs appear.
- [ ] Verify both Home archive links select the correct History view. Open a dig from each entry point, follow album and shop links and return. Check the mosaic with fewer than four covers and the date-only title for unassigned digs.
- [x] Confirm dig browsing adds no AI calls or quota usage. Check query plans with a large synthetic history and verify Home still supports scanning during a failed summary request.
- [x] Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm build` and relevant Playwright tests. Record results and blockers.

Local verification passed lint, typecheck, 152 unit tests, 57 integration tests and the Turbopack production build. Playwright passed 51 tests with the mobile hover test intentionally skipped. The Home expiry test uses a simulated server deadline. Same-day boundaries and recents limits are covered in database and unit tests. Unchecked items above retain the remaining end-to-end combinations for review.

## Later exploration

Observe whether diggers use the cover row to relocate a record, revisit visits at home, and recognise the inferred boundaries. If useful, let them expand **In this dig** to browse recurring labels, shared credits, release periods, musical tags and previous encounters. Distinguish documented metadata from interpreted tags.

Defer naming, notes, manual splitting or merging and persistent dig IDs until there is evidence people need them. Leave out prompts, recommendations, rankings and automatic taste conclusions. A scan alone says nothing about whether the person liked the record.
