# deeg for Shops

**Proposed roadmap · Awaiting approval.** Start with one owner, one branch and the stock list the shop already maintains. Test whether listeners can find records they want and discover music they would have missed. Build a back office only if the owner also needs help registering or selling physical copies.

A shop can participate in discovery while continuing to use Discogs. A shop using deeg for inventory can keep its entire stock private. Both use the same deeg login. Neither requires new hardware.

## Roadmap

| Phase | Deliverable | Decision before proceeding |
| --- | --- | --- |
| [0. Shop workflow](#phase-0--shop-workflow) | Observe intake and a sale. Agree on a shareable stock sample. | Can the owner identify what is physically available? |
| [1. Offline matching](#phase-1--offline-matching) | A repeatable report against local album data | Can we identify albums accurately enough to run a trial? |
| [2. Private stock import](#phase-2--private-stock-import) | Verified owner access, preview, refresh and withdrawal | Can the owner keep a branch snapshot current? |
| [3. Listener discovery](#phase-3--listener-discovery) | Want matches first, then explained suggestions where evidence permits | Can listeners find the recommended records on the shelf? |
| [4. Field trial](#phase-4--field-trial) | Measure usefulness, stock accuracy and owner effort | Repeat, change direction or stop. This is the end of the first pilot. |
| [5. Inventory and checkout](#phase-5--inventory-and-checkout) | Optional phone-based intake, permanent tags and counter sales | Does the shop save time or prevent mistakes? |
| [6. Labels and public tags](#phase-6--labels-and-public-tags) | Optional PDFs and individual music pages | Do printed tags help enough to justify the extra step? |
| [7. Expansion](#phase-7--expansion) | Independently evaluated integrations and discovery features | Which improvements justify their cost and privacy trade-offs? |

## How the pieces fit together

Consider a shop with two copies of Portishead's *Dummy*. A listener has the album on Want. The owner wants to keep using Discogs and writes prices by hand.

- **During the discovery pilot**, the owner confirms that both copies are on the shelf. The listener sees one album match, its last stock check and the approved bin location. The shop never sees who wanted it. If one copy sells, the other can still support the match.
- **If the shop later adopts checkout**, the owner identifies each copy separately. Selling the €25 copy leaves the €38 copy in stock. The customer scanning the €25 copy's sticker can still explore the music after purchase.
- **If the shop stops sharing**, its records disappear from recommendations. Staff retain access to permanent inventory. Public music links have their own settings. The listener's saved album and private visits remain intact.

| Record | What it identifies | Lifetime |
| --- | --- | --- |
| Album | One MusicBrainz release group shared across editions | Shared catalogue metadata |
| Source listing | A seller's offer for a release, possibly with several copies | One branch snapshot, replaced on refresh |
| Inventory item | One physical copy with its own price, condition and tag | Created only by explicit inventory registration, retained through sale and return |
| Discovery | A listener's confirmed encounter or personal Library choice | Controlled by that listener, independent of stock |

A directory listing, past visit, scan or Want entry never establishes stock. Keep [existing shop visits](../product/record_shops.md) and **Your discoveries here** private and distinct from shop-confirmed matches.

## Phase 0 — Shop workflow

One owner reported using Discogs for inventory. We still need to learn whether they use Collection, Marketplace inventory or another tool, what they pay, how much work is manual and which records are physically on sale at this branch. Existing [private shop visits](../product/record_shops.md) establish none of these facts.

- [ ] Review the [v0 field trial](PARTNERSHIPS_V0.md) before pursuing the [retailer pilot](PARTNERSHIPS.md). Local fixture work can proceed independently. Obtain approval before recruiting participants or using real shop data.
- [ ] Ask the owner to demonstrate one intake, a physical sale of an online listing and how they locate two differently graded copies. Record time, double entry and how quickly stock changes reach Discogs.
- [ ] With permission, inspect a redacted export header and a few representative rows. Confirm listing and release identifiers, status values, quantities, branch scope, currency, physical location and how the shop identifies online-only, held or unavailable copies.
- [ ] Agree which records may appear in recommendations, who can see them, how to withdraw them and when to delete the snapshot. Confirm permitted data use before processing third-party metadata.

**Decision.** Start with a seller inventory export only if the owner can confirm a reliable in-store subset. If the owner uses Collection, lacks useful identifiers or cannot share an export, test a small owner-curated list of artist, title and shelf section instead. Never treat a personal collection as sale stock. Pause the live trial if the shop cannot confirm availability.

## Phase 1 — Offline matching

Build a local TypeScript dry run before adding screens or database tables. Given a snapshot and a local catalogue, return row counts, exclusions with reasons, candidate matches, ambiguous or unknown albums, distinct albums and eligible copies. Replaying a file must produce the same result. No production connection, network calls, AI charges or database writes.

Use the local mixed sample at `tests/fixtures/discogs/inventory.csv`. It models a seller export with artist and title added. The [Discogs CSV guide](https://support.discogs.com/hc/en-us/articles/360007622373-Import-and-Export-Your-Inventory-CSV) describes upload fields. Verify the actual export separately. Never upload the fixture or resolve its synthetic IDs against live services.

| Test against the current sample | Expected result |
| --- | --- |
| Read 31 distinct listings | Exclude two drafts. For this test only, assume every remaining listing is eligible. |
| Count stock | 29 active listings, 30 copies, 28 distinct artist/title pairs |
| Compare with the [development catalogue](../../scripts/dev-catalog.mts) | 22 exact album matches. With the populated seed, seven are Want, five Have and ten outside Library. Six pairs remain unmatched locally. |
| Compare separately with the supplied production export | TEST-027 through TEST-031 match five additional pairs. Keep the export private and optional. CI must work without it. |
| Combine both reference sets locally | 27 exact pairs. TEST-024 stays unmatched. These are lookup candidates, not verified editions. |
| Check duplicates | TEST-002 and TEST-025 represent separate copies. TEST-006 has quantity two. A draft copy must not hide an eligible copy of the same album. |

Keep production exports and private answer keys out of Git. The mixed sample is currently local. Before adding automated tests to the repository, supply a self-contained synthetic fixture with equivalent cases and no dependency on untracked files.

Report two separate kinds of coverage. **Album coverage** is the share of distinct eligible artist/title pairs that resolve to an album. **Recommendation coverage** is the share of resolved albums with enough permitted metadata for a musical connection. Break out unparseable rows and missing artist/title separately. A high match rate on the curated fixture demonstrates parser behavior only. Run the same report on a consented shop sample before estimating real coverage.

**Acceptance checks.** Test quoted commas, Unicode, duplicate IDs, malformed quantities, unknown statuses, ambiguous titles, multiple editions and a replay in Vitest. Include a release-only row with no reviewed mapping. It must remain unresolved.

## Phase 2 — Private stock import

### One account, two views

1. An existing user chooses **Profile → Manage a shop** and requests access to their branch. A new owner signs up through the ordinary deeg flow once. Choosing a branch for a dig never grants management access.
2. For the pilot, an operator verifies control of the branch through an independently confirmed shop contact. Approval activates an owner membership linking the existing Better Auth user to that branch. Pending or declined requests leave personal access unchanged.
3. The owner switches between **Personal** and **Shop · [branch name]** without signing in again. Show the branch name throughout intake and checkout. Returning to Personal restores the listener's own view. Switching views never moves records or changes permissions.

Use the [partnership plan's](PARTNERSHIPS.md) proposed `shop_memberships` with one row per user and branch, a role and a status. Inventory and sales belong to the branch. History, Digs and Library remain private to the person. Revoking membership blocks further shop requests even in an existing session, clears the shop view on detection and preserves personal access and shop records. Future staff would each use their own deeg login.

### Owner workflow

The Shop view initially needs only **Import stock**, **Review matches** and **Pause sharing**. Show the branch, source, confirmation time and expiry next to the active snapshot. A preview might say “500 rows read · 40 excluded · 460 eligible listings · 390 distinct albums · 330 matched”. Let the owner inspect exclusions by reason, approve shelf labels and see what changed since the previous upload. Never show a real customer's results in the preview.

For an approved pilot, start with 500–1,000 listings or a smaller confirmed subset. Treat each upload as a complete replacement for the agreed subset. The pilot never writes back to Discogs.

1. **Authorize.** Check the signed-in owner’s active membership for this branch before preview, activation, refresh, withdrawal or export.
2. **Preview.** Parse UTF-8 CSV with quoted fields using a CSV-aware parser. Validate headers and rows with Zod. Propose limits of 5 MB and 1,000 rows. Reject malformed files, conflicting listing IDs, partial updates and unexpected schemas. Show row numbers and reasons. Discard raw files, private notes and unneeded columns. Never log rows.
3. **Filter.** Accept only known active statuses, positive integer quantities and owner-confirmed physical stock. Exclude drafts, sold, expired, held, online-only and unknown states. Keep listing identity separate from release identity. A two-disc album is one copy unless the sale quantity says otherwise.
4. **Match.** Reuse reviewed release-to-album mappings, then compare artist and title against local MusicBrainz release groups using Unicode normalization, case folding and whitespace cleanup. Require a unique candidate. Flag conflicting evidence, ambiguous versions and missing fields for review. A Discogs release ID and a MusicBrainz release-group ID identify different things. Never infer a pressing or silently select the first search result.
5. **Review coverage.** Show how many eligible albums have a match, how many need review and how many have enough musical evidence for recommendations. Where local coverage is poor, let an operator verify a small subset via the [existing catalogue workflow](../METADATA.md). Respect the shared request throttle. Skip unresolved rows. Do not trigger a bulk metadata or AI job.
6. **Activate.** Show a customer preview and require explicit branch consent for private recommendations. Activate the approved snapshot atomically. An invalid or cancelled replacement leaves the prior snapshot unchanged. Re-importing identical data creates no duplicates and never silently renews freshness. Remove missing listings on replacement.
7. **Expire.** Show the last physical stock confirmation time. For the trial, reconfirm before each session and expire after 24 hours at most. Let the owner hide a listing or pause the whole branch immediately. Recheck eligibility on each read and when returning to the page. Suppress stale results. Purge superseded snapshots and remove pilot stock on withdrawal or trial completion.

**Acceptance checks.** Verify that a pending owner cannot activate stock, a revoked owner loses access immediately and another branch cannot read or overwrite the preview. Exercise concurrent replacements, cancelled imports, identical replays, explicit reconfirmation, listing withdrawal, branch pause and expiry. A failed refresh must never extend the previous snapshot's lifetime.

## Phase 3 — Listener discovery

On a participating branch page, an invited signed-in listener chooses **Find records for me**. Keep **Your discoveries here** unchanged. Historical Want counts describe past encounters and must never be labelled as current inventory.

| Section | Selection and display |
| --- | --- |
| From your Want list | Intersect the listener's current Want release groups with eligible stock. Show each album once, even when several copies or editions match. |
| You might also like | Exclude Want, Have and previously encountered albums for this discovery test. Return up to three unfamiliar albums with a specific musical reason and an owner-approved shelf section where available. |
| No useful matches | Explain whether stock needs refreshing, no albums overlap or musical evidence is limited. Keep normal digging and search available. |

For example, someone who wants *Dummy* could see it under Want and find an unfamiliar record in Electronic, bin 04, because a documented performer also appears on an album they saved. Display the snapshot time and encourage checking with staff. An album match promises neither a particular edition nor a reservation.

Start with exact Want matches. Then compare eligible candidates against the listener's saved albums using available shared metadata and documented credits. Reuse [existing similarity rules](../AI.md#similarity) only when enough permitted evidence exists. Use the strongest qualifying connection per candidate, break ties by album ID and explain the actual link. Never borrow another account's AI insights or private edits. Genre alone cannot satisfy the existing sound threshold. If coverage is thin, run a Want-only test and report that limitation.

Compute results on demand for the authenticated listener. No public catalogue, arbitrary stock queries, exact quantities or cross-shop price comparison. Keep prices hidden during this trial. Limit repeated lookups and explain to the owner that any eligible album might be revealed. Tag-page price and availability settings do not grant discovery permission. Opening results must not create scans, change Library status, start a dig or invoke an AI provider. Never share individual matches, identities or libraries with the shop.

### From a match to a record on the shelf

1. Show artist, album, the reason for the match and **Stock checked** with a local date and time. Only show a section or bin approved for customers. When copies occupy different bins, list distinct approved locations without revealing quantities.
2. Let the listener expand a suggestion to see the shared credit or musical traits and the saved album that explains it. Keep personal reasons out of shared links. A suggestion can be new to deeg's history even if the listener already knows the music.
3. Offer the existing explicit Want action for a verified album. Someone who finds the physical copy can scan it through the normal dig flow. A tap, save or scan is never proof of purchase.
4. On return, recheck consent and eligibility. If the last copy disappears, remove the suggestion and leave the listener's Library untouched. If stock expires, explain that the shop needs to refresh it. Never imply the shop has no relevant records just because evidence is missing.

**Acceptance checks.** Test Want deduplication, Have exclusion, previous encounters, deterministic ties, sparse data and a listener with an empty Library. In mobile Playwright, hide the last listing while viewing a result, return to the page and switch accounts. Verify the response contains no other listener's data and the visit created no unintended scan, save or AI request.

## Phase 4 — Field trial

Invite 10–20 listeners at one branch after approval. Give each a short ordinary dig before showing matches. Record what they already intended to buy. Ask which suggestions they located, found unfamiliar, considered worth hearing and bought. Ask whether they would have found the record unaided. Keep voluntary aggregate counts with denominators and separate existing Wants from unfamiliar discoveries.

| Proposed pilot threshold | If missed |
| --- | --- |
| At least 80% of distinct eligible artist/title pairs matched and at least 19 of 20 sampled matches correct | Improve mapping or narrow the subset before judging recommendations. |
| At least 18 of 20 suggested records physically located | Fix refresh timing, branch scope or shelf information. |
| At least half of listeners shown unfamiliar suggestions find one worth exploring | Review coverage and evidence. Report how many listeners received no suggestions separately. |
| Owner can refresh in ten minutes or less and wants a second trial | Investigate workflow friction before extending the pilot. |

These thresholds are proposed decisions, not measured outcomes. Report zero denominators as insufficient evidence. Record purchases separately from saves. A small guided trial cannot establish incremental sales. If promising, compare similar visits with and without suggestions before making revenue or subscription claims.

### Choose the next experiment

- **Good discovery results and manageable refreshes.** Repeat with a second shop. A discovery-only shop can stop here.
- **Stale listings after physical sales.** Try the reconciliation report in phase 7 before proposing automated synchronization.
- **Slow intake or error-prone checkout.** Test phase 5 on a small part of the shop's inventory. Ask the owner which existing step deeg would replace.
- **No clear benefit or permission withdrawn.** End the trial, remove pilot stock and retain the existing private discovery experience.

### Commercial validation

Measure the two benefits separately. For discovery, track additional purchases the listener attributes to a suggestion and check the claim against comparable visits. For operations, time the same intake and checkout tasks before and after the change. Count time spent refreshing files, correcting matches and reconciling listings.

For illustration, at €22 per incremental sale and 40% gross margin, three extra sales contribute €26.40 before additional costs. At €15 an hour, saving 76 minutes is worth €19 of owner time. Ask whether the shop would renew at €19 per month for discovery, or €39 with operational tools. These are interview prompts. Record willingness to renew separately from actual paid retention. Include support time, acquisition, hosting, AI, metadata access and founder time before projecting profit. Billing is outside the pilot.

## Phase 5 — Inventory and checkout

**Conditional second pilot.** Start with manual registration, handwritten numbers and checkout on a phone. Add camera shortcuts after that loop works. The owner can run it with an internet connection and a pen. Printing and public tag pages arrive in phase 6.

### Moving from a snapshot to permanent stock

A discovery upload never creates permanent copies, tags or sales. If the owner chooses to adopt inventory, offer **Register selected copies** in a separate review. Confirm the branch, physical quantity, format, selling price and condition for each copy. Preserve the source listing and release references where available. Preview already-linked copies, missing details and conflicts before saving. A listing with quantity two produces two tagged items only after confirmation.

For this operational trial, use one stock source per branch for discovery. When switching to managed inventory, retire the temporary snapshot and request fresh sharing consent. Show only owner-approved available copies. Recheck availability after sales, withdrawals and returns. A later CSV must never silently restore sold stock, overwrite local edits or double-count linked copies. The owner still updates Discogs separately.

### The first sale without a printer

1. The owner enters *Dummy* by Portishead manually or confirms a cover match, chooses LP, grades the copy VG+ and enters €25.
2. **Save & next** creates one available copy and its virtual sticker. The phone shows **Write #04821 on the price sticker** in large type. Keep the last number visible until the owner starts the next record. Writing it down is optional.
3. The owner adds a second copy, graded NM at €38. It gets **#04822**, even though the cover and manufacturer barcode are identical.
4. At checkout the owner types **04821** on the phone keypad. The basket shows *Dummy*, VG+, €25. No camera, printer or AI request is needed.
5. The customer pays through the shop's usual system. The owner taps **Confirm sale**. Only #04821 leaves available stock. The other copy remains available.
6. Months later the owner can select the remaining stock and download a sheet of stickers. The second copy still has **#04822**. No record needs to be registered again.

### Four screens

| Screen | Owner actions |
| --- | --- |
| Home | Start intake or checkout, see available copies, today's additions and sales, and, once printing is enabled, open the print queue. |
| Add records | Photograph a cover, scan a manufacturer barcode, search by artist and title or enter details manually. Confirm the copy and continue through a batch. |
| Inventory | Search by number, artist, title or barcode. Filter by availability and label status. Edit a copy, preview its tag, export inventory as CSV, print selected tags or withdraw a copy. |
| Checkout | Enter a short number, scan a tag QR or barcode, search by text or use a cover photo. Review the basket, confirm a sale and review or reverse recorded sales. |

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

### What a phone scan does

| Context | Result |
| --- | --- |
| Add records | Suggest an album from the cover or known barcode. Wait for the owner to confirm a new copy. |
| Inventory | Open a tag's exact copy for authorized editing. Searching by cover or manufacturer barcode may return several copies. |
| Checkout | A tag or handwritten number selects one copy. Require confirmation among multiple candidates. Flag sold, removed, unknown or wrong-branch items. |
| Personal | Follow the existing private discovery flow. Never create shop stock. |
| Ordinary camera opening a printed QR in phase 6 | Open the individual music page. Never add anything to a basket. |

Keep photos transient. Show provider and billing implications before enabling recognition, validate responses with Zod and never switch automatically from a personal key to hosted billing. Manual entry, number entry and local barcode lookup remain usable if recognition fails.

### Checkout and corrections

Scanning in checkout adds an available copy to the basket. Show the authoritative current price before confirmation, including any change since the item entered the basket. Let the owner remove lines or cancel without changing stock.

Record payment externally. On confirmation, save the sale and its line prices and move all selected copies from **Available** to **Sold** in one transaction. Reject duplicate lines, stale prices and unavailable items before committing. If another device sold a copy, leave the entire basket unsold on this device and identify the conflict. Retrying a confirmed request must never create a second sale.

Record a reversal against the original sale line for a return or mistake. Restore that copy once, preserving its number and history. Use **Removed** for damaged, missing or withdrawn stock. Record a reason and allow a correction. Keep stock state independent of label state.

Show the basket total and allow an optional cash, card or other payment note. The shop's existing till handles payment and receipts. If payment succeeded but saving the sale failed, show the unresolved sale, let the owner check its status and retry the same confirmation without taking payment again. Show the recorded price on each sale line even after a later price edit.

### Operational trial

Start with 200–500 records including duplicates and records without barcodes. Observe the owner using handwritten numbers first. Then offer printed tags. Measure registration time excluding grading, lookup time by method, wrong-copy selections, stock discrepancies and how often the owner chooses to print. Reconcile against a physical count and ask whether the owner would keep using the phone-only workflow.

- [ ] Verify number allocation under concurrency, leading zeros, rollover, idempotent saves, duplicate copies, conflicting sales, failed transactions and repeated reversals.
- [ ] Test two branches with the same short number. Reject unauthorized reads, edits, exports and sales, including when membership is revoked with a basket open.
- [ ] Complete the two-copy sale without camera access, AI or printing. Verify cancellation preserves both copies and a reversal restores only the correct one. Confirm personal activity stays separate.
- [ ] Repeat the import after a sale and confirm no copy is recreated. Test that withdrawing discovery consent removes matches without deleting permanent stock.

## Phase 6 — Labels and public tags

### Print later

Offer an individual PDF and a batch PDF for one tested A4 adhesive sheet layout. Include a preview, paper dimensions and actual-size printing instructions. Support an ordinary printer or print shop. Default the queue to available copies. A shop can skip it entirely.

| Label state | Meaning |
| --- | --- |
| Digital only | No print confirmed. |
| Printed | The owner confirmed printing the current label version. |
| Needs reprint | A visible field changed since the last confirmed print. |

Downloading a PDF or opening a print dialog leaves the status unchanged. Confirm only the copies successfully printed, against the versions exported. A price change after export must still flag an older confirmed print for replacement. Private note edits never require reprinting. Reprints preserve both identifiers.

### Individual QR discovery

**Inventory is private by default.** Neither visitors nor signed-in listeners can browse or search the full stock list. Personalized matches require separate consent. Anyone with a tag link can open that one album page, including someone who received a shared link. A scan, a past visit or a Want entry never establishes availability. The [public directory proposal](PUBLIC_DISCOVER.md) is independent of tag access.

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

### Physical validation

Start with removable stickers on protective outer sleeves. Check legibility, adhesive residue and QR scanning on a real sheet. Ask which details the owner would share and whether price changes make reprinting burdensome.

- [ ] Confirm ordinary consumer scans create no tags. Verify signed-out visitors and signed-in listeners cannot list stock, look up handwritten numbers or change publication settings.
- [ ] Check the page and response data for all four visibility combinations, starting with both off. Reopen the same link after disabling sharing, selling one of two copies, reversing the sale and withdrawing the copy. Verify no stale price, branch availability or private fields leak.
- [ ] Export a batch, change one price, confirm a partial print and check reprint status. Scan a physical sheet with two phones and verify each QR and handwritten number resolve to the intended copy.

## Phase 7 — Expansion

Evaluate each option independently. Broader sharing always requires new consent. Preserve the private mode even for shops that use all the back-office tools.

| Extension | First experiment |
| --- | --- |
| New arrivals and shop selection | Show relevant additions since a listener's last visit, using confirmed arrival dates. A CSV refresh alone does not establish an arrival date. Compare participating branches by musical fit without ranking prices. |
| More like this in this shop | After an intentional album lookup, suggest eligible alternatives with a shared performer, composition or supported sound connection. Keep ordinary album discovery usable with no participating shop. |
| Selected records or public catalogue | Let the owner publish and withdraw selected arrivals first. Evaluate a full browsable catalogue separately. Keep price publication optional. |
| In-store browsing | Test temporary access through an entrance QR. A shared static code cannot prove physical presence. |
| Discogs reconciliation | Compare a fresh export with linked copies and sales. Flag sold-here/still-listed, missing listings and quantity disagreements for review. Absence from a file does not establish a sale. |
| Authorized sync | Only after reviewing API access, permitted use, source precedence, retries, conflicts and recovery. Start with a preview of proposed changes. Do not silently modify external listings. |
| Staff and branches | Give each employee their own login and branch role. Test transfers, revocation and isolation before supporting several locations. |
| Optional hardware | Test a 2D scanner, thermal printer or preprinted unassigned QR rolls only if owners ask. Link a supplied code to an existing copy through an authorized action. Never require re-registration. |

Keep payment processing, fiscal receipts, automatic pressing identification, marketplace sales, subscriptions and advanced reporting outside these pilots. Any later proposal needs separate review.

## Engineering and release checks

Keep the [modular monolith](../ARCHITECTURE.md). Use Next.js server services and repositories, Better Auth sessions, Zod validation and reviewed Drizzle migrations on PostgreSQL. Reuse shared albums and branches. Add storage only when the corresponding phase is approved.

| Phase | Proposed storage and safeguards |
| --- | --- |
| 1 | Offline files only. Keep real exports private. |
| 2–4 | Branch memberships, snapshot consent, confirmation and expiry, listing rows with quantity, eligibility and nullable album match. Enforce listing uniqueness within a snapshot. Compute results on demand without storing listener profiles or scores. |
| 5 | Physical items, source links, inventory events, sales and sale lines. Allocate numbers atomically. Enforce unique branch numbers and globally unique public codes. |
| 6 | Label versions and confirmations per copy, two owner-controlled visibility flags per branch. Render PDFs and public responses from the permitted fields. |

Before each live increment, review provider access, artwork and metadata permissions. Run lint, typecheck, Vitest, PostgreSQL integration and relevant Playwright tests. Record actual results, device limitations and blockers. Check a physical sample with the owner before showing matches to listeners. No pilot, deployment or commercial commitment is authorized by this plan.
