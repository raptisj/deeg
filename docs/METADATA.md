# MusicBrainz integration

## Access and licensing review

Reviewed on 2026-12-14. API access, reuse of data and artwork rights are separate decisions.

- The [MusicBrainz API](https://musicbrainz.org/doc/MusicBrainz_API) offers free non-commercial access. Its [rate limiting policy](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) requires meaningful identification and limits the public service to an average of one request per second per IP. Other applications sharing an outbound IP can affect this allowance.
- [MetaBrainz account guidance](https://metabrainz.org/supporters/account-type) points open-source developers to its non-profit tier for datasets and the live data feed. Confirm the applicable public API arrangement with MetaBrainz before hosted use. The project license alone does not determine eligibility. No hosted approval, account registration or subscription is claimed.
- The [data license](https://musicbrainz.org/doc/About/Data_License) and [database breakdown](https://musicbrainz.org/doc/MusicBrainz_Database) distinguish CC0 core facts from supplementary material under CC BY-NC-SA 3.0. The adapter retains only the release-group MBID, title, joined artist credit and first release date. It discards annotations, ratings, tags, relationships, individual releases and other fields.
- [Cover art](https://musicbrainz.org/doc/Cover_Art) has separate rights. No artwork source has been cleared. Artwork retrieval and display are disabled by default. Document permission for the chosen source and intended use before enabling artwork.

## Optional album artwork

The server flag `COVER_ART_ENABLED` defaults to false. Only the exact value `true` enables lookup and display on authorized album detail pages. Keep it off pending rights and privacy review. The [Cover Art Archive](https://coverartarchive.org/) states that image copyrights remain with their owners. Attribution and remote hosting do not establish permission.

After a verified album is accessible through a completed scan or bookmark, the page independently checks the [release-group front thumbnail](https://musicbrainz.org/doc/Cover_Art_Archive/API) using HEAD, the configured MusicBrainz user agent and a three-second request timeout. The archive has a separate serialized queue. A valid 307 records the canonical 500px URL, a 404 records missing artwork, and temporary errors leave the last confirmed state unchanged. Results are reused for 24 hours, then checked on the next visit. No scan waits on this check. A representative release-group cover may differ from the photographed edition.

The browser requests the external image directly without a referrer. The archive and its redirect hosts can see the visitor's IP and the artwork requested. Deeg stores no image bytes or redirect targets. Missing or failed images show a vinyl placeholder. To suppress a particular album, set its artwork status to `suppressed` and clear source, URL and checked time together. Refreshes cannot overwrite suppression. To disable all artwork, unset the flag and restart the server.

## Search and verification

See [local configuration](SETUP.md#musicbrainz) and [the HTTP contract](API.md#phase-4-metadata-search). The adapter uses [release-group search](https://musicbrainz.org/doc/MusicBrainz_API/Search) with literal Lucene terms. It requests up to ten results. A search result remains a candidate regardless of ranking. Searches never create albums.

The scan service calls the internal verification service to save a selected candidate. It checks the canonical MBID against a fresh local row with matching provenance, or performs a [release-group lookup with artist credits](https://musicbrainz.org/doc/MusicBrainz_API/Examples). Artist and title must match after Unicode NFC normalization, case folding to lowercase and collapsing whitespace. A mismatch fails without saving. The lookup date supersedes the search date. Missing dates stay null, and partial dates remain year or year-month strings. This verifies a catalog identity, not a match to a photograph.

The repository writes the album and three generated links atomically after the lookup. Concurrent writes share the canonical release-group UUID constraint. Older results cannot replace fresher rows. The album ID stays stable across refreshes. Provenance records the source, entity and canonical URL. Freshness uses the existing fetched timestamp.

## Limits and failure behavior

- Ten search attempts per verified account per rolling minute, including cache hits. Identical concurrent queries share a request. Concurrent verification of the same identity shares both lookup and persistence.
- A single process-wide queue serializes searches, lookups and retries. At most eight calls may be pending. Starts are spaced at least one second apart. Each attempt has a five-second timeout and a one MiB body limit. Redirects are rejected.
- HTTP 429, 502, 503 and 504 may be retried once. Both seconds and HTTP dates in Retry-After defer the shared queue. When the remaining cooldown exceeds five seconds, callers receive a temporary failure while the cooldown stays active. Malformed results, network exceptions and timeouts do not trigger immediate repeats.
- The configured freshness interval applies to up to 100 in-memory search entries and to verified PostgreSQL records. With no approved interval configured, requests revalidate rather than assume freshness. Failed refreshes leave previous records intact but do not serve them as newly verified. Expiry is separate from deletion.
- The queue and in-memory state assume one Node process. Implement shared coordination before adding workers or instances.

## Listening destinations

The server constructs HTTPS searches on fixed Spotify, YouTube and Bandcamp hosts from encoded artist and title text. Every generated link has type `search`. They make no availability claims. No streaming API is called and no provider URL is accepted from a search result. Album details reconstruct search URLs from the stored verified facts, label each search and open it externally with `noopener noreferrer`. The MusicBrainz source link uses the validated release-group ID.
