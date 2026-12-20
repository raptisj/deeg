# Record shops v0 — Private discovery in four or five shops

**Status** — Both increments are implemented locally for all signed-in users. Real shop registration and field testing are pending.

This personal trial comes before the acquisition pilot in [Record shop partnerships](PARTNERSHIPS.md). It tests whether choosing a shop once while digging makes it easier to find a record again. Start with four or five manually registered shops. No retailer participation is needed.

**The key test** is a return visit. Can you walk into a shop, open deeg and quickly answer “Which records did I want here last time?”

## Decisions for review

| Decision | Proposal |
| --- | --- |
| Navigation | Keep Home, Library and Discover. Put the shop picker beside the scanner and the shop list in Discover. |
| Identity | deeg maintains one shared entry per physical branch. Every selection resolves to its stable ID. |
| Personal history | Associate each scan with zero or one shop. Derive recent shops from confirmed scans. |
| Active selection | Remember the shop in this browser for this account until Clear, sign-out or two hours of inactivity. |
| Access | All signed-in users share the registry. Only the owner can see or change their scan associations. |
| Scope | Ship in two independently testable increments. Test both together after registering the initial branches. |

## 1. Scan in a shop

### Start and repeat

On Home, place **Choose shop** immediately above the photo controls. Keep the existing no-shop flow available without an extra tap or prompt.

1. Tap **Choose shop**. A bottom sheet asks **Where are you digging?** and explains that the shop will be saved privately with subsequent scans.
2. Tap a shop. Close the sheet and show **Digging at [shop]** with a dropdown and **Clear**. Keep the camera and gallery controls ready.

Show each active branch once, with its neighbourhood or address. On first use, show all shops alphabetically. In the picker and Discover, show up to three branches in **Recent shops**, ordered by latest confirmed scan first. List the remaining branches alphabetically under **Other shops**. Omit empty sections. With five shops, the list needs neither search nor favourites.

A selection takes effect immediately. Opening the picker, selecting a shop or following a future referral without confirming a scan creates no lasting visit history.

### During a session

| Event | Expected behaviour |
| --- | --- |
| Browse albums, switch tabs within deeg or refresh | Keep the unexpired selection visible on return to Home. |
| Select a cover | Capture the current shop or no shop with the draft. Show that choice on the preview and any restored draft. |
| Switch shops or tap Clear | Apply the change to future covers. Leave pending and completed scans unchanged. |
| Retry, restore, confirm manually or replay a request | Keep the original association, even after expiry or a switch. Older drafts without a shop stay unassigned. |
| Two hours pass without selecting a shop or starting a new cover there | Clear the active selection. Check on return to Home and before accepting a new cover. Browsing alone does not extend it. |
| Sign out or change accounts | Clear active selection and isolate private caches. Never activate a shop on another device from synced history. |
| Local storage fails | Keep the selection in memory while possible. Scanning without a shop remains available. |

Show the shop on recent scans and in History. **Edit shop** on a confirmed History entry reuses the picker to add, change or remove that scan’s association. Editing history never activates a shop or changes the scan date. Removing the last association removes the shop from Recents, while an active branch remains selectable.

## 2. Return to a shop

Use the existing empty **Discover** page for **Record shops**. Show recent and other shops directly, without an intermediate menu. Each recent row shows the branch, last scan date, discovery count and current Want count.

- **Discover → Start digging** beside a shop activates it and returns to Home in two taps from the main navigation.
- Tapping the shop name opens `/discover/shops/[slug]` without activating it. Include **Start digging** on this page too.
- **Your discoveries here** groups confirmed scans by local calendar date, newest first. **All** includes repeat scans. **Want** shows each currently wanted album once, at its latest scan here. Open the existing album page from either view.
- On album details, **Discovered at** lists each associated branch once with its latest scan date. Group unassigned scans under **No shop**. Allow adding, changing or removing a shop for one confirmed scan at a time. Hide the section when no confirmed scans remain.

Count discoveries as confirmed scans and wanted albums as distinct albums currently marked Want. A record scanned at two shops can appear in both Want views. Changing Library status updates both views. Deleting a scan removes only its evidence of discovery and preserves Library membership. A date group is not a verified visit, and historical scans say nothing about stock.

**Example acceptance case** — Scan the same album twice at A and once at B, then mark it Want. A shows two discoveries and one wanted album. B shows one of each. Remove B from its scan. B disappears from Recents and the album’s shop list. The scan remains in History and the album remains in Want.

## 3. Keep one identity per physical shop

deeg owns the registry. A listing carries no endorsement or partnership claim. Different branches of the same business receive different IDs. Renames retain the original ID and stable slug.

- Register reviewed branches with the [operator commands](../SETUP.md#register-a-record-shop). Review names, spelling variants and full addresses against the registry before adding a branch. Assign stable IDs and unique slugs. Repeating registration must preserve existing references and fail on conflicting identities.
- A unique slug prevents a repeated key from creating another row. It cannot detect the same branch entered under a different name. Manual review is the duplicate check at this scale.
- Deactivate closed or mistaken listings instead of deleting referenced rows. Preserve historical labels and allow removal or correction. Exclude inactive entries from new selections and reject new assignments to them.

**Later contribution flow** — Anyone could suggest a missing shop by name and location. Show likely matches first. A deeg reviewer would link the suggestion to an existing branch or approve a new one. Only approved identities enter the registry. An official, revocable QR code would resolve to an existing ID and offer the same explicit activation. Opening a link alone would neither create a shop nor establish physical presence. Defer submissions, moderation, QR codes and referral tracking.

## 4. Implementation sequence

Follow the existing [architecture](../ARCHITECTURE.md), [API conventions](../API.md), [database model](../DATABASE.md) and [privacy rules](../SECURITY.md). No new service, dependency, auth table or background job is needed.

### Increment 1 — Attribution and correction

1. **Migrate and register.** Check the authenticated account on the server for every pilot read and write. Generate and review an additive Drizzle migration for `shops` (UUID, unique slug, name, neighbourhood, address, city, country, active flag, creation time) and nullable `scans.shop_id` referencing it. Existing scans stay null. Register only reviewed branches.
2. **Read and write.** Add a shop list service for the picker. Accept an optional validated shop ID on initial multipart `POST /api/scans`. Persist it with the original attempt. Replays return the stored attempt. Retry and confirmation cannot override it. Add owner-scoped `PATCH /api/scans/:id` with `{shopId: UUID | null}` for completed scans only.
3. **Handle failure.** Validate inputs with Zod, enforce exact Origin on writes and verify active membership in the registry server-side. Reject invalid new assignments before provider calls or quota reservation. Keep the draft and offer reselection or explicit submission without a shop. Existing attempts can finish if a branch later becomes inactive.
4. **Wire up Home and History.** Add the picker, expiry, draft snapshot, labels and editing. Preserve the existing 24-hour photo expiry. Use account-scoped browser state for the selection. No persistent session table or visit log.
5. **Field check.** Try two shops on one outing and an unassigned scan at home. If the selection is routinely forgotten or carries over unexpectedly, fix that before expanding.

### Increment 2 — Rediscovery

1. Extend the list with owner-filtered counts. Add a paginated shop history query using existing cursor conventions and a current Want filter. Derive album shop summaries from the same account’s confirmed scans.
2. Build Discover, the shop page and album context. Reuse existing artwork, album links and empty states. Refresh affected queries after confirmation, correction, deletion and Library changes.
3. Verify repeat visits on a phone. Update product, API, database, security and testing docs to describe only shipped behaviour.

**Privacy and rollback** — Keep shop context out of shared album metadata, AI and MusicBrainz requests, public caches and logs. No GPS, guest access, retailer reporting or new analytics. Preserve quotas, billing choices and photo handling. Roll back the application independently of the additive schema. Preserve historical associations.

## 5. Verification before enabling the pilot

- **Vitest** — Selection, exact expiry boundary, switching, account changes, draft restoration and missing storage.
- **Integration** — Fresh and upgraded databases, repeat registration, identity conflicts, anonymous access, foreign origins, cross-account reads and edits, inactive IDs, retries, duplicate submissions, counts and independent deletion.
- **Playwright** — Mobile and desktop two-tap paths, keyboard access, ordinary scanning, manual confirmation, correction, album return, Want changes and the two-shop example above. Mock external providers.
- Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm build` and `pnpm test:e2e`. Record results and blockers. Check camera, gallery and reopening on real phones separately.

## 6. Decide whether to expand

Choose at least one regular stop and two nearby shops. Test for roughly three to four weeks, including repeat visits. Keep a manual note per outing of intended shops, selections made before the first scan, corrections, unexpected carryover and useful return lookups.

| Proposed signal | Trial target |
| --- | --- |
| Start a familiar shop from Home | Two taps in under five seconds |
| Continue scanning | Zero additional actions per cover |
| Remember to start | At least 80% of intended shop visits, recording the raw counts |
| Attribution mistakes | Record every mistake and leave none unresolved |
| Return value | Reopen shop history at least twice and use it to identify a previously wanted record at least once |

If the return lookup proves useful but starting is easy to forget, test a better prompt or QR entry next. If the history rarely helps, pause before building partner infrastructure. A successful personal trial warrants interviews with other diggers and owners. It cannot establish acquisition, retailer demand or sales impact.

**Keep Discover broad.** A dedicated Shops tab becomes worth reconsidering if people regularly open deeg to browse shops independently of scanning. Future opt-in public collections or wantlists could sit alongside shops in Discover under separate approval. Publishing a list must never implicitly publish scan history, dates or shop associations. Leave public profiles, social features, staff picks, enquiries, holds, inventory and commercial tools outside v0.
