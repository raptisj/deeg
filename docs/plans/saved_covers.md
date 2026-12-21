# Save covers and scan later

**Status** — Proposal only. Phase A covers an already loaded Home page. Phase B would let someone open the scanner without a connection.

## Goal

Let someone photograph a stack of records without waiting for recognition between covers. They can do this on a good connection or after losing reception in a shop. Once online, they choose which covers to scan and review any uncertain matches together.

**Protect the single scan.** Someone who always taps **Scan cover** should encounter the same default action, number of taps, provider options, results and retries as today. No mode picker, extra network request or requirement to finish saved covers first.

## Phase A · Save on this device

### Home and capture

| Moment | Proposed experience |
| --- | --- |
| Online, nothing saved | Keep Home unchanged. On the existing photo preview, add **Save for later** as a secondary action alongside **Scan cover** and **Discard**. |
| Home is open and reception drops | Show **You’re offline. Take photos now and scan them when you’re back online.** Keep camera and gallery available. Make **Save for later** primary on the preview. |
| A save succeeds | Announce **Saved on this device for up to 24 hours.** Return immediately to the photo buttons. Show a compact **5 saved covers · Review** row below the scanner only when there are items. |
| The connection returns | Show **You’re back online. You have 5 covers ready to scan.** Offer **Scan all 5 covers** and **Review** when eligible. Keep the queue idle until the user acts. |
| Home reopens online | Restore the same account’s unexpired items and show the count. Restoring, focusing a tab or reconnecting never sends a photo. |

Keep the current **Unfinished scan** separate. A preview is already temporarily saved for recovery. **Save for later** moves an unsubmitted preview into the queue exactly once. Discarding or replacing a subsequent preview never removes queued covers. An interrupted submission stays attached to its original attempt.

When storage fails, keep the preview available and explain that it could not be saved. If offline, suggest taking a photo with the phone’s camera for gallery import later. Make this limitation clear before leaving Home. Reloading offline still shows the existing offline page in Phase A.

### Review and process

1. **Review** opens a list in capture order with thumbnails, shop if known, local selection time and expiry. Allow selection and removal before submission. Preserve the shop chosen for each cover even if the active shop changes or expires.
2. Show the provider, billing mode, possible charges and available hosted allowance before starting. Saving uses no allowance. If only five of twelve can be scanned, let the user choose five. Keep the remainder until discard or expiry. Allow local capture even at zero allowance, with an expiry warning. Keep immediate hosted scanning disabled at the limit.
3. **Scan all** or **Scan selected** authorizes only the displayed selection and billing choice. Process one at a time in the foreground. Show progress, identified count, items needing attention and remaining count. **Pause** stops the next submission. Let a current request settle. Give an immediate scan priority over starting another queued cover.
4. Save verified matches through the normal History flow. Continue past individual covers needing review. Let the user resolve them with existing suggestions, manual search or retry controls. Avoid opening albums automatically, which could trigger separate insight charges.
5. Pause on lost connectivity, leaving Home, session expiry, provider or billing mismatch, exhausted quota or service throttling. Explain why and offer **Resume** after rechecking eligibility. Never switch from a personal key to hosted billing. Newly saved covers wait for a separate selection.

### Capture time in History and Digs

Only confirmed scans appear in History and Digs. Place each one at the time the person captured the cover. For example, covers captured at Shop A at 10:00, Shop B at 12:30 and Shop A again at 15:00 should produce three visits even if all are confirmed at 19:00. None should appear as a current dig at 19:00.

1. **Record once.** For both immediate and saved scans, set `capturedAt` when the camera returns the photo to deeg or the person selects a gallery image. Use a UTC instant and display it in local time. Skip EXIF. Keep the original value through compression, saving and restoration.
2. **Persist on first submission.** Extend multipart `POST /api/scans` with optional `capturedAt`. Add a nullable `scans.captured_at` column through a reviewed Drizzle migration. Validate the timestamp with Zod and check it against server receipt time, allowing the 24-hour retention window and a small clock tolerance. Fall back to confirmation time for implausible device clocks. Replays, retries and manual confirmation must preserve the initial decision even after the window closes. Keep receipt and confirmation timestamps server-generated. Use server time for billing, quotas, rate limits and security checks.
3. **Use one timeline.** Order completed scans by `COALESCE(captured_at, scanned_at)` with scan ID as the tie-breaker. Older scans and clients without capture time keep their existing chronology without a backfill. Use the same timestamp for [History](../../src/server/repositories/discovery.ts) display, sorting and pagination, Home’s recent scans, shop recency and [Digs](../../src/server/repositories/digs.ts). Review index usage for this ordering.
4. **Recalculate visits on confirmation.** Apply the existing shop-change and two-hour inactivity rules in capture order across the whole account. Use capture time for visit ranges and compare the latest capture against server time for **Current dig**. A late confirmation can split or merge visits. Refresh affected lists and dig details, including previously loaded pages.

### Delivery plan

1. **Extend local storage.** Upgrade [the IndexedDB draft store](../../src/features/scanner/draft.ts) without losing the existing pending slot or changing its expiry. Add a separate collection keyed by account and submission UUID. Reuse [compression](../../src/features/scanner/compress.ts). Store the compressed JPEG, original shop snapshot, selection time, expiry and minimal recovery state. Validate stored records with Zod. Move the draft and enforce limits in one transaction. Report success only after commit.
2. **Add capture and review controls** to the [scanner](../../src/features/scanner/scanner.tsx). Start with proposed limits of 20 queued photos or 25 MB total, whichever comes first. Never evict an older cover to make room. Preserve the single draft’s recovery path. Treat browser connectivity as a hint and handle actual request failures even when the browser reports online.
3. **Reuse the [scan API](../API.md#scanning).** Claim one item transactionally across tabs, with recovery after a tab closes. Persist its original key and confirmed provider and billing choice before sending. Verify the active account matches the queue owner before processing and stop on account changes. Authorize every operation server-side from the session. Keep all existing rate, budget and image checks.
4. **Recover each item independently.** Persist the scan ID and revision as soon as known. Reconcile interrupted attempts before advancing. Use the table below to decide when to release the image. Refresh affected History, Home and shop views through the existing invalidation paths.

| Outcome | Next step |
| --- | --- |
| Unknown result after connection loss | On explicit resume, check a known scan ID or replay the original submission key. Use the existing recovery endpoint for unexpected HTTP 408 or 504 responses only. Never mint a new key for the same attempt. |
| Identifying or verifying | Check status without starting another recognition call. Keep the item recoverable while other covers proceed. |
| Completed | Remove the local photo and pending entry. Show the result in History. |
| Needs confirmation or metadata retry | Retain a local reference to the server attempt for review. Release the photo when image retry is no longer possible. Reuse the saved candidates or metadata. |
| Image retry permitted | Keep the photo until its original deadline. Require deliberate retry with the current revision. |
| Invalid shop or unsuitable image | Offer the existing shop correction or no-shop flow before recognition. For a non-cover, explain that a different photo is needed. Continue with unrelated items. |

### Boundaries and decisions

- **Privacy.** Extend the [single-cover retention rule](../SECURITY.md) to a bounded queue. Expire each item 24 hours after selection, including local review references. Show the deadline. Purge expired entries while open and on next access, and check expiry before every upload. Warn before sign-out and clear local data across tabs on sign-out. Keep photos out of logs, query caches, service worker caches and permanent server storage. Browser storage can be cleared or evicted.
- **Architecture.** This is a one-way queue for photos only. PostgreSQL remains authoritative for scans. No sync engine, new service, background worker, offline recognition or offline edits to History and Library. Keep the existing service worker unchanged for Phase A.
- **Before release.** Update [architecture](../ARCHITECTURE.md#dashboard-and-offline-behavior), security, [product flows](../PRODUCT.md#home) and README to describe the implemented exceptions to single-photo storage, offline writes and capture at the hosted limit. Preserve the ban on automatic uploads after restore.

### Phase A acceptance checks

- [ ] Confirm the three-shop-visit example in reverse order. Verify History, Home and shop views agree, including when a delayed scan splits or joins visits. Check the exact two-hour boundary and a visit across midnight.
- [ ] Mix legacy and new scans with equal timestamps across page boundaries. Verify stable ordering without skips or duplicates. Test gallery selection, clock skew, invalid input and a retry or manual confirmation the next day. Verify capture time cannot change the billing day.
- [ ] Compare an immediate scan with an empty, populated and paused queue. Verify unchanged taps, requests, provider override, confirmation, recovery and discard.
- [ ] Load Home, disconnect, save several covers across shop changes, discard one and reconnect. Verify zero uploads until explicit submission. Reopen online and verify order, shop, expiry and isolation from the unfinished draft.
- [ ] Exercise an upgrade with a pending draft, blocked or full storage, failed writes, expiry while closed, sign-out across tabs and a different account signing in. No false save confirmation or cross-account preview or upload.
- [ ] Interrupt a batch after server acceptance, resume from two tabs and verify one attempt and charge per cover. Test session loss, invalid shop, failed personal key, changed billing, insufficient allowance and throttling.
- [ ] Mix clear matches, ambiguous covers and failures. Verify review survives reload, metadata retries avoid recognition, and processed photos are removed when no longer needed.
- [ ] Run lint, typecheck, Vitest unit and integration suites, production build and relevant Playwright flows. Check camera use, storage and suspension on real iPhone and Android devices.

## Phase B · Open the scanner offline

Prioritize this if people often arrive without having opened Home, or lose access after the browser unloads the page. During the pilot, ask how often this happens and whether users finish batches before expiry.

- After a prior online visit, make a minimal capture interface and its required assets available through the [service worker](../../public/sw.js). Review the public-only caching policy first. Keep authenticated pages, API responses, photos and sign-in callbacks out of the cache.
- Define how a returning device can save safely without a live session. Prevent access to another account’s covers on shared devices. Require online account verification before upload. Test offline launch, account changes, service worker updates and storage eviction.
- Reuse Phase A storage, review and submission. Consider opt-in processing on reconnect only after reviewing consent, charges, mobile data and the current restore policy. Keep manual processing available and make no promise of completion while the app is closed.
