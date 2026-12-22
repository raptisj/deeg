# Saved covers and offline launch

**Phase A implemented. Phase B proposed.** See [Saved covers](../product/saved_covers.md) for capture on an open Home page, batch processing, time limits and recovery.

## Phase A field checks

[Automated coverage](../TESTING.md#saved-covers) includes browser storage, interruptions, billing and capture-time ordering. Confirm real-device behavior on iPhone and Android.

- [ ] Open Home online, disconnect, switch shops and take several photos. Check camera return, gallery selection, storage pressure and a failed save. Confirm a single immediate scan still works after reconnecting.
- [ ] Background the browser during a batch, restore it and reconnect. Verify that only an explicit action continues processing and an interrupted cover keeps its original attempt.
- [ ] Check expiry after 24 hours, browser eviction, sign-out across tabs and account changes. Verify another account cannot see or submit the previous account’s covers.
- [ ] Confirm late matches appear under the original visits. Record device, browser, outcome and blockers without photos or account identifiers.

## Phase B · Open the scanner offline

Prioritize this if people often arrive without having opened Home, or lose access after the browser unloads the page. During the pilot, ask how often this happens and whether users finish batches before expiry.

- After a prior online visit, make a minimal capture interface and its required assets available through the [service worker](../../public/sw.js). Review the public-only caching policy first. Keep authenticated pages, API responses, photos and sign-in callbacks out of the cache.
- Define how a returning device can save safely without a live session. Prevent access to another account’s covers on shared devices. Require online account verification before upload. Test offline launch, account changes, service worker updates and storage eviction.
- Reuse Phase A storage, review and submission. Consider opt-in processing on reconnect only after reviewing consent, charges, mobile data and the current restore policy. Keep manual processing available and make no promise of completion while the app is closed.
