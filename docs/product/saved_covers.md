# Saved covers

**Purpose.** Photograph a stack of records without waiting for recognition between photos. Home must already be open when reception drops. Opening or reloading offline shows the offline page. Recognition requires a connection.

## Capture and review

1. Take a photo or select a gallery image. **Scan cover** still submits one cover immediately when eligible. **Save for later** moves the preview into the queue and frees the scanner. Saving works even at the daily hosted limit and consumes no allowance.
2. Open **Review** to check thumbnails, original branches, selection times and expiry. Remove unwanted covers or select a subset. For example, with five hosted scans left and twelve photos, select five and leave the other seven on the device.
3. Choose **Scan all** or **Scan selected**. Keep Home visible. The app submits one cover at a time. A spinner shows when processing is underway. Open Review to see which cover is being processed. Newly saved covers wait for a separate selection.
4. **Pause** lets the current request settle. Losing connectivity or hiding Home pauses further submissions. After returning, check the selection and choose **Resume**. Restoring, reconnecting or opening another tab never starts an upload.

## What happens to each cover?

When exact searches return no candidates, Deeg tries a shorter artist credit where possible and then the title alone. It stops at the first results or error. These searches reuse the recognition result. Only full title matches appear initially after a title-only search. Expand **Show less likely matches** to see partial titles. You confirm any broader match before it enters History.

| Outcome | What the listener can do |
| --- | --- |
| Verified | Find it in History. The batch leaves album pages closed, avoiding automatic insight requests. |
| Uncertain | Compare the cover with the results. Choose **Confirm album** for one match or tap the correct album in a list. Expand manual search below the cards to change the query. The selected album stays highlighted while saving. A confirmation appears when the album is saved to History. |
| Unidentified | Choose **Scan another side** to preview a clearer photo or the back cover. **Cancel** discards the preview. Only **Scan this photo** sends it and may incur charges. The original cover, shop, capture time and expiry stay unchanged. **Remove cover** discards the item. |
| Manual search | Choose **Search manually** to edit the suggested title or try an artist. When a new scan is unavailable, the field opens directly. A failed search can be repeated without using scan allowance. Change the text before repeating a successful search. |
| MusicBrainz unavailable after recognition | Retry metadata using the saved result without a second recognition call. |
| Interrupted submission | Review checks the existing attempt automatically when online. If it is still pending, choose **Refresh status**. Only explicit resumption can resend a photo, using the original submission key. |
| Branch unavailable before submission | Change that cover’s branch or use no shop. |
| Session, billing, key, allowance or rate limit prevents scanning | Resolve the issue before continuing. Restore the original provider and billing for an interrupted retry. A failed personal key never switches to hosted billing. |

## Storage and time

The signed-in account has one separate **Unfinished scan** and up to 20 queued items with a combined 25 MB photo limit in this browser’s IndexedDB. A new preview can replace the unfinished one without clearing the queue. Failed saves leave the preview available. If storage is full or unavailable, use the phone camera and import later.

Photos and review references expire 24 hours after selection. Retrying does not extend the deadline. A failed metadata lookup keeps the original photo because an empty retry may still allow recognition. A new side is held in memory only. If a scan fails, **Retry original photo** uses the saved original when available. The app releases it once image retries end. A thumbnail alone cannot be used for recognition. A small preview can remain on this device for comparison until confirmation, removal, sign-out or expiry. The app clears local covers on sign-out across tabs and checks expiry on access. Browser eviction can remove items earlier. Photos never become permanent server records.

A gallery image uses selection time, regardless of when the original photo was taken. The first submission fixes the validated capture time. Implausible or missing times fall back to confirmation time. Only confirmed records enter History and [digs](digs.md). Server time governs billing and limits.

See [scan contracts](../API.md#scanning), [privacy](../SECURITY.md#scan-privacy), [browser scenarios](../../tests/e2e/saved-covers.spec.ts) and [offline launch plans](../plans/saved_covers.md).
