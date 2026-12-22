# Scan and identify a cover

**Purpose.** Identify a vinyl or CD album from a photo, verify the result against MusicBrainz and keep a private record of the encounter. Each confirmed scan creates one History entry. Adding the album to Library is a separate choice.

## Scan one record

1. On Home, optionally [choose a branch](record_shops.md). Choose **Take photo** or **Choose image**. The gallery accepts JPEG, PNG and WebP. If the browser cannot prepare the image, try a smaller file.
2. Check the preview and shop. **Discard cover** lets you start over. [Save for later](saved_covers.md) keeps the photo on this device. **Scan cover** submits it using the [current AI settings](ai_settings.md). Recognition may incur charges.
3. The provider suggests an artist and title. MusicBrainz supplies the catalog matches. Deeg attempts automatic verification only when there is one high-confidence suggestion and one matching result, their artist and title agree and any suggested year matches the first release year.
4. Before saving, deeg checks the release-group identity, artist and title against the catalog. A verified result shows **Scan added to History**. Choose **View album** for [album details](album_details.md) or **Scan another cover** to keep going.

A MusicBrainz release group represents the album across editions. A cover photo cannot establish the exact pressing. The app removes image metadata before sending the prepared photo to the selected provider. Anything visible in the frame goes with it. MusicBrainz receives text and identifiers. The server keeps no permanent photo.

## When the result is uncertain

| Result | Next action |
| --- | --- |
| Several plausible albums | Check the artist, title, year and available cover previews. Choose one to verify and save. |
| No matching suggestion | If suggestions are visible, expand **None of these? Search manually.** Search by artist or album. Review up to ten catalog results. Select a match to verify it, revise the query or return to the original suggestions. |
| Unclear or unrecognized cover | Search manually or take another photo. A back cover with a title or tracklist can help. |
| Image classified as unrelated to a cover | Choose a different image. That attempt cannot be manually confirmed. |
| Verification cannot establish a match | No entry appears in History until an album is confirmed. Search ranking alone cannot save a scan. |

## Recover without starting over

- **MusicBrainz unavailable.** After automatic retries, **Retry MusicBrainz** reuses stored recognition results. It needs no new image or provider call.
- **Recognition failed.** When offered, retry recognition with the original provider. Another provider request may incur charges. Check credentials, daily allowance and connectivity if blocked.
- **Response timed out.** After an unexpected 408 or 504, the app looks up the original attempt. Choose **Check scan status** if it is still running. Reusing the request identity avoids creating a duplicate encounter.
- **Home closed.** Reopen Home online in the same browser and account within 24 hours of selection. **Unfinished scan** can restore one draft. Choose **Scan cover** for an unsubmitted photo, **Try again** for a recoverable attempt or **Discard**. Selecting another cover replaces this draft. A failed local write means the current page may be the only way to retry.

Capture time determines where a successful scan appears in [History](history.md) and [digs](digs.md). Server time determines allowance and rate limits. Retaking a photo as a new scan can consume another slot.

See [scan contracts](../API.md#scanning), [verification rules](../METADATA.md#search-and-verification), [image limits](../SETUP.md#image-limits), [scan logic](../../src/server/services/scans.ts) and [integration scenarios](../../tests/integration/scan-scenarios.ts).
