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
- During scans, automatic searches and verification lookups retry network errors, timeouts and HTTP 429, 502, 503 or 504 up to twice. Wait 1.5 then 3 seconds outside the shared queue, within the scan deadline. Manual text searches retain one retry for those HTTP statuses.
- `Retry-After` delays the entire queue. Delays over five seconds return a temporary failure while the cooldown continues. Retrying metadata reuses the saved suggestions or selected match without calling the AI provider.
- A failed refresh preserves the stored album but cannot verify a new scan against stale data.

## Optional album artwork

The [Cover Art Archive](https://coverartarchive.org/) may show a different edition. The browser requests artwork directly, exposing the visitor’s IP address and requested cover to external hosts.

When enabled, deeg checks artwork after a scan completes and on album detail visits. Checks reuse confirmed results for 24 hours. Recent scans, History and Library use the last saved URL without checking availability. A list opened before a check finishes can show the record icon until the next refresh. Temporary failures preserve the last confirmed state. To hide an album’s cover permanently, set its status to `suppressed` and clear the source, URL and check time together. Refreshes respect suppression.

## Optional MusicBrainz credits

Migration 0008 and the [three switches](SETUP.md#optional-album-credits) support a staged rollout. Verification retains ordered group artist IDs and credited names when valid. The existing display credit preserves join phrases. No credit requests run as part of recognition, verification, ranking or prefetch.

A visible album detail page can refresh a shared snapshot. [Browse releases with recordings](https://musicbrainz.org/doc/MusicBrainz_API#Browse) and require a complete page of at most 100 releases. Keep official title matches consistent with the first known date at shared precision. Skip apparent special editions.

For multiple eligible releases, compare ordered recording IDs across all discs. Require complete tracklists and a strict majority with the same sequence. Any other release must contain that entire sequence followed only by additional tracks. Among matching standard releases, prefer an exact date match, then the lowest release MBID. Recheck the selected sequence on detail lookup before storing anything. Conflicting versions, ties and truncated results remain ambiguous.

A reference release does not identify a listener's copy. Read its tracklist, recording relationships and release credits in one lookup. Bound responses to 1 MiB and the stored projection to 256 KiB. Optional work yields to pending scans and provider cooldowns on the [shared limiter](../src/server/metadata/throttle.ts). An in-flight request can still delay a scan.

| Source | Stored use |
| --- | --- |
| [Artists, releases, media, recordings and instruments](https://musicbrainz.org/doc/MusicBrainz_Database) | Core catalogue identities, credited names, dates, positions, titles and instrument attributes for display |
| [Artist–recording](https://musicbrainz.org/relationships/artist-recording) and [artist–release](https://musicbrainz.org/relationships/artist-release) relationships | Explicit performance and production roles for source-linked explanations and optional matching |
| [Recording–work](https://musicbrainz.org/relationships/recording-work) relationships | Work IDs and titles for comparing performances. Skip partial, medley and unrecognized qualifiers. |

These catalogue fields and relationships fall under the [core data classification](https://musicbrainz.org/doc/MusicBrainz_Database#Licensing). Display source links to MusicBrainz. Hosted API access still requires separate review. No community genre assignments, ratings, annotation text, raw provider responses or additional AI inputs are included.

The database stores the next eligible refresh time in `retry_at`. Only a subsequent visible album visit can start the refresh. There is no timer, scheduled job or automatic rescan. Complete snapshots become eligible after 30 days. Empty or ambiguous catalogues wait seven days. Transient failures back off from five minutes, doubling after each failed refresh up to 128 hours.

Within one refresh, each browse or release request can retry twice for network failures, timeouts and HTTP 429, 502, 503 or 504. Wait 1.5 then 3 seconds outside the shared queue, or longer if required by `Retry-After`. Stop if the delay would exhaust the shared 12-second deadline. Scans retain priority. Validation errors and permanent HTTP errors end the attempt immediately.

Failed refreshes preserve the last good display with a stale notice. Ambiguous or mismatched sources suppress display until resolved. Only fresh, complete, non-compilation releases can support related results. A complete empty response removes obsolete evidence.
