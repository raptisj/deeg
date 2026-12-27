# deeg for Shops — discovery from imported inventory

**Revised proposal · 27 December 2026 · Awaiting approval**

Test whether a listener can find a record they want or discover an unfamiliar album on a shop's shelves using a stock list the owner already maintains. Start with one branch, a read-only CSV snapshot and a private **Find records for me** action on the existing shop page.

This revises the order of work in the [original shop MVP](deeg_for_shops.md). Try discovery before investing in intake, labels or checkout. The owner keeps using Discogs. The proposed experiment requires no second account, printer, dedicated scanner, payment integration or catalogue migration.

## 1. Establish what the shop actually tracks

One owner reported using Discogs for inventory. We still need to learn whether they use Collection, Marketplace inventory or another tool, what they pay, how much work is manual and which records are physically on sale at this branch. Existing [private shop visits](../product/record_shops.md) establish none of these facts.

- [ ] Review the [v0 field trial](PARTNERSHIPS_V0.md) before pursuing the [retailer pilot](PARTNERSHIPS.md). Local fixture work can proceed independently. Obtain approval before recruiting participants or using real shop data.
- [ ] Ask the owner to demonstrate one intake, a physical sale of an online listing and how they locate two differently graded copies. Record time, double entry and how quickly stock changes reach Discogs.
- [ ] With permission, inspect a redacted export header and a few representative rows. Confirm listing and release identifiers, status values, quantities, branch scope, currency, physical location and how the shop identifies online-only, held or unavailable copies.
- [ ] Agree which records may appear in recommendations, who can see them, how to withdraw them and when to delete the snapshot. Confirm permitted data use before processing third-party metadata.

**Decision.** Start with a seller inventory export only if the owner can confirm a reliable in-store subset. If the owner uses Collection, lacks useful identifiers or cannot share an export, test a small owner-curated list of artist, title and shelf section instead. Never treat a personal collection as sale stock. Pause the live trial if the shop cannot confirm availability.

## 2. First deliverable — an offline overlap report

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

## 3. Import a private branch snapshot

For an approved pilot, start with 500–1,000 listings or a smaller confirmed subset. Treat each upload as a complete replacement for the agreed subset. Deeg never writes back to Discogs.

1. **Authorize.** Use the owner's existing Better Auth account and manually verified branch membership. Switch between Personal and Shop without signing in again. Enforce membership on every branch management operation. A directory listing or selected dig grants no access.
2. **Preview.** Parse UTF-8 CSV with quoted fields using a CSV-aware parser. Validate headers and rows with Zod. Propose limits of 5 MB and 1,000 rows. Reject malformed files, conflicting listing IDs, partial updates and unexpected schemas. Show row numbers and reasons. Discard raw files, private notes and unneeded columns. Never log rows.
3. **Filter.** Accept only known active statuses, positive integer quantities and owner-confirmed physical stock. Exclude drafts, sold, expired, held, online-only and unknown states. Keep listing identity separate from release identity. A two-disc album is one copy unless the sale quantity says otherwise.
4. **Match.** Reuse reviewed release-to-album mappings, then compare artist and title against local MusicBrainz release groups using Unicode normalization, case folding and whitespace cleanup. Require a unique candidate. Flag conflicting evidence, ambiguous versions and missing fields for review. A Discogs release ID and a MusicBrainz release-group ID identify different things. Never infer a pressing or silently select the first search result.
5. **Review coverage.** Show how many eligible albums have a match, how many need review and how many have enough musical evidence for recommendations. Where local coverage is poor, let an operator verify a small subset via the [existing catalogue workflow](../METADATA.md). Respect the shared request throttle. Skip unresolved rows. Do not trigger a bulk metadata or AI job.
6. **Activate.** Show a customer preview and require explicit branch consent for private recommendations. Activate the approved snapshot atomically. An invalid or cancelled replacement leaves the prior snapshot unchanged. Re-importing identical data creates no duplicates and never silently renews freshness. Remove missing listings on replacement.
7. **Expire.** Show the last physical stock confirmation time. For the trial, reconfirm before each session and expire after 24 hours at most. Let the owner hide a listing or pause the whole branch immediately. Recheck eligibility on each read and when returning to the page. Suppress stale results. Purge superseded snapshots and remove pilot stock on withdrawal or trial completion.

Keep this inside the [existing modular monolith](../ARCHITECTURE.md). Reuse branch and album records. Proposed Drizzle storage covers branch memberships, snapshots with consent and expiry, and listing rows with source ID, quantity, eligibility and nullable album match. Scope listing uniqueness to snapshot and source listing ID. Review generated SQL before applying changes. No stored listener profiles, recommendation scores or new background services.

## 4. Listener experience

On a participating branch page, an invited signed-in listener chooses **Find records for me**. Keep **Your discoveries here** unchanged. Historical Want counts describe past encounters and must never be labelled as current inventory.

| Section | Selection and display |
| --- | --- |
| From your Want list | Intersect the listener's current Want release groups with eligible stock. Show each album once, even when several copies or editions match. |
| You might also like | Exclude Want, Have and previously encountered albums for this discovery test. Return up to three unfamiliar albums with a specific musical reason and an owner-approved shelf section where available. |
| No useful matches | Explain whether stock needs refreshing, no albums overlap or musical evidence is limited. Keep normal digging and search available. |

For example, someone who wants *Dummy* could see it under Want and find an unfamiliar record in Electronic, bin 04, because a documented performer also appears on an album they saved. Display the snapshot time and encourage checking with staff. An album match promises neither a particular edition nor a reservation.

Start with exact Want matches. Then compare eligible candidates against the listener's saved albums using available shared metadata and documented credits. Reuse [existing similarity rules](../AI.md#similarity) only when enough permitted evidence exists. Use the strongest qualifying connection per candidate, break ties by album ID and explain the actual link. Never borrow another account's AI insights or private edits. Genre alone cannot satisfy the existing sound threshold. If coverage is thin, run a Want-only test and report that limitation.

Compute results on demand for the authenticated listener. No public catalogue, arbitrary stock queries, exact quantities or cross-shop price comparison. Keep prices hidden during this trial. Limit repeated lookups and explain to the owner that any eligible album might be revealed. Tag-page price and availability settings do not grant discovery permission. Opening results must not create scans, change Library status, start a dig or invoke an AI provider. Never share individual matches, identities or libraries with the shop.

## 5. Verification before the field trial

- [ ] **Vitest** — Verify the fixture counts, quoted commas, Unicode, duplicate IDs, malformed quantities, unknown statuses, ambiguous titles, multiple editions and deterministic ranking. Test sparse metadata without invented explanations.
- [ ] **PostgreSQL integration** — Test idempotent replacement, rollback, concurrent activation, removal, expiry and reversal of consent. Deny cross-branch writes, revoked memberships and access to another listener's results.
- [ ] **Playwright on mobile** — Preview and activate, find a Want match, inspect a reason, hide a listing and revisit. Verify no stale details after switching accounts, no private fields in responses and no changes to personal history.
- [ ] Run lint, typecheck, unit and integration suites and relevant E2E tests. Record results and blockers. Check a physical sample with the owner before showing matches to listeners.

## 6. Measure value and decide what to build next

Invite 10–20 listeners at one branch after approval. Give each a short ordinary dig before showing matches. Record what they already intended to buy. Ask which suggestions they located, found unfamiliar, considered worth hearing and bought. Ask whether they would have found the record unaided. Keep voluntary aggregate counts with denominators and separate existing Wants from unfamiliar discoveries.

| Proposed pilot threshold | If missed |
| --- | --- |
| At least 80% of distinct eligible artist/title pairs matched and at least 19 of 20 sampled matches correct | Improve mapping or narrow the subset before judging recommendations. |
| At least 18 of 20 suggested records physically located | Fix refresh timing, branch scope or shelf information. |
| At least half of listeners shown unfamiliar suggestions find one worth exploring | Review coverage and evidence. Report how many listeners received no suggestions separately. |
| Owner can refresh in ten minutes or less and wants a second trial | Investigate workflow friction before extending the pilot. |

These thresholds are proposed decisions, not measured outcomes. Report zero denominators as insufficient evidence. Record purchases separately from saves. A small guided trial cannot establish incremental sales. If promising, compare similar visits with and without suggestions before making revenue or subscription claims.

**Next decision**

- If listeners find records and the owner can maintain the snapshot, repeat at a second shop. Evaluate new arrivals and shop selection only with fresh, separately authorized inventory.
- If stale online listings after counter sales are the main problem, test a reconciliation report first. Consider API synchronization only after reviewing permissions, provider terms and conflict handling.
- If intake or checkout is the main burden, revisit the [phone-only inventory plan](deeg_for_shops.md). Preserve one login, optional QR printing, automatic virtual tags, handwritten numbers and confirmed sales. A temporary imported listing must never create a permanent tag or sale.
- If neither listeners nor the owner see enough value, stop the pilot and delete the snapshot. Keep the existing private discovery experience intact.
