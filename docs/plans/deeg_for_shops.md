# deeg for Shops MVP

**Revised sequence.** The [discovery pilot](shop_inventory_discovery.md) proposes testing imported stock first. This document retains the inventory and checkout design for shops that need those tools.

**Proposed pilot** for one owner at one physical branch. Every confirmed inventory addition gets a digital tag. Printing is optional. The owner can run intake and checkout with an existing phone, an internet connection and a pen.

Review the [v0 field trial](PARTNERSHIPS_V0.md) before deciding whether to start a [retailer pilot](PARTNERSHIPS.md). This proposal is separate from the private discovery MVP. A [directory listing](../product/record_shops.md) grants no business access and makes no claim about stock.

## One account, two views

1. An existing user chooses **Profile → Manage a shop** and requests access to their branch. A new owner signs up through the ordinary deeg flow once. Choosing a branch for a dig never grants management access.
2. For the pilot, an operator verifies control of the branch through an independently confirmed shop contact. Approval activates an owner membership linking the existing Better Auth user to that branch. Pending or declined requests leave personal access unchanged.
3. The owner switches between **Personal** and **Shop · [branch name]** without signing in again. Show the branch name throughout intake and checkout. Returning to Personal restores the listener's own view. Switching views never moves records or changes permissions.

Use the [partnership plan's](PARTNERSHIPS.md) proposed `shop_memberships` with one row per user and branch, a role and a status. Inventory and sales belong to the branch. History, Digs and Library remain private to the person. Revoking membership blocks further shop requests even in an existing session, clears the shop view on detection and preserves personal access and shop records. Future staff would each use their own deeg login.

## The first sale without a printer

1. The owner photographs *Dummy* by Portishead, confirms the album, chooses LP, grades the copy VG+ and enters €25.
2. **Save & next** creates one available copy and its virtual sticker. The phone shows **Write #04821 on the price sticker** in large type. Keep the last number visible until the owner starts the next record. Writing it down is optional.
3. The owner adds a second copy, graded NM at €38. It gets **#04822**, even though the cover and manufacturer barcode are identical.
4. At checkout the owner types **04821** on the phone keypad. The basket shows *Dummy*, VG+, €25. No camera, printer or AI request is needed.
5. The customer pays through the shop's usual system. The owner taps **Confirm sale**. Only #04821 leaves available stock. The other copy remains available.
6. Months later the owner can select the remaining stock and download a sheet of stickers. The second copy still has **#04822**. No record needs to be registered again.

## Four screens

| Screen | Owner actions |
| --- | --- |
| Home | Start intake or checkout, see available copies, today's additions and sales, and open the print queue. |
| Add records | Photograph a cover, scan a manufacturer barcode, search by artist and title or enter details manually. Confirm the copy and continue through a batch. |
| Inventory | Search by number, artist, title or barcode. Filter by availability and label status. Edit a copy, preview its tag, export inventory as CSV, print selected tags or withdraw a copy. |
| Checkout | Enter a short number, scan a QR or barcode, search by text or use a cover photo. Review the basket, confirm a sale and review or reverse recorded sales. |

### Intake and identification

Require artist, title, format and selling price. Default condition to ungraded. Offer media and sleeve grades, purchase cost, section, label, catalogue number, edition notes and private notes. Remember format and section during a batch. Leave price and grades for the owner to confirm per copy.

Use cover recognition to suggest an album. A known manufacturer barcode can suggest details from this shop's previous entries. For an unknown barcode, retain it and offer cover recognition, search or manual entry. Allow an unmatched record without a catalogue link. Never infer a specific pressing from the cover.

Only a confirmed inventory save creates a copy and tag. A retry of the same save returns the original pair. An explicit second addition creates another pair. Consumer scans, previews, cancelled intake, checkout lookups and reprints create none. Keep business intake out of personal History, Digs and Library.

### One copy, two identifiers

| Identifier | Rule |
| --- | --- |
| Handwritten number | Allocate the next number within the shop, starting at `00001`. Show at least five digits and expand past `99999`. Accept `4821`, `04821` or `#04821` in the number field. Never recycle numbers, including after sale or withdrawal. |
| QR destination | Generate a globally unique, unpredictable public code for `/r/[code]`. Keep it stable through edits, printing, sale and reversal. The short number never serves as a public lookup key. |

The virtual sticker shows artist, title, price, format, grades, short number and QR. Render it from current data on demand. A digital tag alone cannot identify an unmarked physical copy. If a cover, barcode or search matches several copies, show their numbers, grades, prices and sections. Require the owner to choose. If indistinguishable, ask them to check the physical copies before proceeding.

### Print later

Offer an individual PDF and a batch PDF for one tested A4 adhesive sheet layout. Include a preview, paper dimensions and actual-size printing instructions. Support an ordinary printer or print shop. Default the queue to available copies. A shop can skip it entirely.

| Label state | Meaning |
| --- | --- |
| Digital only | No print confirmed. |
| Printed | The owner confirmed printing the current label version. |
| Needs reprint | A visible field changed since the last confirmed print. |

Downloading a PDF or opening a print dialog leaves the status unchanged. Confirm only the copies successfully printed, against the versions exported. A price change after export must still flag an older confirmed print for replacement. Private note edits never require reprinting. Reprints preserve both identifiers.

### Checkout and corrections

Scanning in checkout adds an available copy to the basket. Opening a QR in a regular camera opens discovery only. Show the authoritative current price before confirmation, including any change since the item entered the basket. Let the owner remove lines or cancel without changing stock.

Record payment externally. On confirmation, save the sale and its line prices and move all selected copies from **Available** to **Sold** in one transaction. Reject duplicate lines, stale prices and unavailable items before committing. If another device sold a copy, leave the entire basket unsold on this device and identify the conflict. Retrying a confirmed request must never create a second sale.

Record a reversal against the original sale line for a return or mistake. Restore that copy once, preserving its number and history. Use **Removed** for damaged, missing or withdrawn stock. Record a reason and allow a correction. Keep stock state independent of label state.

## Customer discovery

**Inventory is private by default.** In the MVP, neither visitors nor signed-in listeners can browse or search a branch's stock. Anyone with a tag link can open that one album page, including someone who received a shared link. A scan, a past visit or a Want entry never establishes availability. The [public directory proposal](PUBLIC_DISCOVER.md) is independent of tag access.

A printed QR opens a read-only album page without sign-in. Show artist, title, permitted metadata, external listening links and any approved public sound description, clearly distinguished from verified facts. For unmatched records, show the confirmed artist and title. Require sign-in to save a matched album to Want. Opening a tag never triggers an AI charge, records a personal scan or updates inventory.

### Owner controls for tag pages

Offer two independent branch settings, both off by default. Preview the customer view before saving. Explain that these settings apply to all existing and future tag links for the branch. They do not change the text on physical stickers.

| Show availability | Show price | What a customer sees alongside the music for an available copy |
| --- | --- | --- |
| Off | Off | Music only |
| On | Off | Available at this branch, with the branch name |
| Off | On | Current selling price only |
| On | On | Branch availability and current selling price |

Explain that a visible price can indirectly suggest availability. After sale or withdrawal, keep the same music page and omit both fields, even if another copy is available. After a reversal, apply the current settings again. Never expose the reason a field disappeared.

Evaluate visibility on the server for every tag request. Return only permitted fields and prevent stale cached responses after a change. Exclude inventory numbers, exact quantities, costs, margins, suppliers, private notes, sales history, customer identities and personal activity from all public responses.

### Options to evaluate after the pilot

Keep the branch's publication settings separate from stock status and print history. Any broader sharing requires a new owner opt-in. Enabling price or availability on tags gives no permission to list stock elsewhere.

| Possible extension | What to validate |
| --- | --- |
| Want matches and personalized recommendations | Show eligible records to the listener while keeping their library and taste private from the shop. Explain that repeated searches could reveal stock and test safeguards against bulk lookups. |
| Selected records | Let the owner publish chosen arrivals and withdraw them individually. |
| Public catalogue | Let customers browse stock if the owner chooses broad publication. Keep pricing optional and avoid cross-shop price comparisons. |
| In-store browsing | Test temporary access through an entrance QR. A shared static code cannot prove physical presence. |

## Implementation sequence

Keep the existing [modular monolith](../ARCHITECTURE.md). Use a separate business area, shared album metadata and independent shop inventory. Each phase below is proposed.

1. **Prove handwritten checkout.** Verify the pilot owner's relationship to the branch manually. Authorize every business read, export and write from the Better Auth session and active membership. Add reviewed Drizzle migrations for membership, copies, inventory events, sales and sale lines. Store both identifiers and print versions on the copy. Enforce shop-number and public-code uniqueness in PostgreSQL. Allocate numbers atomically. Deliver manual intake, virtual preview, inventory search, checkout and reversal.
2. **Add phone scanning.** Support batch cover intake, manufacturer barcodes and QR lookup. Validate inputs and provider responses with Zod. Keep photos transient. Confirm provider usage rights, limits and billing before enabling recognition. Preserve manual entry when the camera or provider fails, with no automatic billing fallback.
3. **Add discovery and export.** Store the two visibility flags per branch, restrict changes to its verified owner and build the public page with an explicit field allowlist. Add individual and batch PDFs, print confirmation, CSV export and dashboard counts. Review metadata and artwork permissions before publication. Test the complete pilot workflow on real phones and paper.

## Acceptance checks

- [ ] With one existing login, request access, verify pending access is denied, approve membership and switch views without another login. Confirm personal and shop scans stay separate. Revoke membership while checkout is open and verify the sale fails without changing stock or interrupting personal access.
- [ ] In Vitest and PostgreSQL integration tests, cover concurrent number allocation, leading zeros, rollover, repeated saves, duplicate copies, conflicting sales, failed transactions and repeated reversals.
- [ ] Verify two shops can each have #04821 without cross-shop access. Reject unauthorized reads, edits, exports and sales even with a valid QR or guessed item ID.
- [ ] In Playwright, complete the example sale without camera access, AI or printing. Verify a cancelled checkout preserves both copies and a reversal restores the correct one.
- [ ] Confirm ordinary consumer scans create no tags. Verify signed-out visitors and signed-in listeners cannot list stock, look up handwritten numbers or change publication settings.
- [ ] Check the page and response data for all four visibility combinations, starting with both off. Reopen the same link after disabling sharing, selling one of two copies, reversing the sale and withdrawing the copy. Verify no stale price, branch availability or private fields leak.
- [ ] Export a batch, change one price, confirm a partial print and check reprint status. Scan a physical sheet with two phones and verify each QR and handwritten number resolve to the intended copy.
- [ ] Before pilot use, run lint, typecheck, unit, integration and relevant end-to-end tests. Record results and unresolved hardware or browser issues.

## Pilot decision

Start with 200–500 records including duplicates and records without barcodes. Observe the owner using handwritten numbers first. Then offer printed tags. Measure registration time excluding grading, lookup time by method, wrong-copy selections, stock discrepancies and how often the owner chooses to print. Reconcile against a physical count and ask whether the owner would keep using the phone-only workflow.

Show the owner all four tag previews. Record which details they would share, whether they would publish selected records or a full catalogue, and what concerns they have about competitors, stale listings or preserving in-store discovery. Use their feedback to decide whether to test Want matches next.

Defer dedicated printer integration, supplied sticker rolls, payment processing, fiscal receipts, automatic pressing identification, marketplace sync, multi-branch operations, subscription billing and advanced reporting.
