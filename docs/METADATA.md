# MusicBrainz metadata

## Access and licensing review

Deeg keeps the release-group ID, title, artist credit and first release date. Before adding fields such as ratings or annotations, review the [MusicBrainz data license](https://musicbrainz.org/doc/About/Data_License). Confirm hosted API access with [MetaBrainz](https://metabrainz.org/supporters/account-type) before launch. Keep `COVER_ART_ENABLED=false` until [artwork rights](https://musicbrainz.org/doc/Cover_Art) and privacy are reviewed.

## Search and verification

- [Search](API.md#albums-and-insights) returns up to ten candidates. Ranking alone never verifies an album.
- Before saving, compare the selected release-group ID, artist and title with a fresh catalog record. Normalize Unicode, case and whitespace. Reject mismatches.
- Prefer the lookup date over the search date. Preserve partial dates and leave unknown dates empty.
- Generate listening searches from verified artist and title text. A search link makes no claim that the album is available.

## Limits and failure behavior

- Each account gets ten searches per rolling minute, including cache hits. Identical concurrent searches or verifications share one request.
- MusicBrainz responses with status 429, 502, 503 or 504 allow one retry. `Retry-After` delays the entire queue. Delays over five seconds return a temporary failure while the cooldown continues.
- A failed refresh preserves the stored album but cannot verify a new scan against stale data.

## Optional album artwork

The [Cover Art Archive](https://coverartarchive.org/) may show a different edition. The browser requests artwork directly, exposing the visitor’s IP address and requested cover to external hosts.

When enabled, deeg checks artwork after a scan completes and on album detail visits. Checks reuse confirmed results for 24 hours. Recent scans, History and Bookmarks use the last saved URL without checking availability. A list opened before a check finishes can show the record icon until the next refresh. Temporary failures preserve the last confirmed state. To hide an album’s cover permanently, set its status to `suppressed` and clear the source, URL and check time together. Refreshes respect suppression.
