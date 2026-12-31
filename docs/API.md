# API reference

Paths below start with `/api`. Use an active session and the application’s exact `Origin` for writes. Send JSON unless specified otherwise. Deletes take no body and return 204.

Responses include `X-Request-Id`. Errors return `{error: {code, message, retryable}, requestId}`. Failed scans can also include [scan state](../src/lib/scans.ts). Reuse the same `Idempotency-Key` after a network interruption.

## Scanning

| Request | Contract |
| --- | --- |
| `POST /scans` | Send one multipart `image`, optionally one `shopId` UUID for an active branch and one UTC ISO `capturedAt` timestamp, and a UUID `Idempotency-Key`. Replaying the key returns the existing attempt. |
| `POST /scans/recover` | After an unexpected HTTP 408 or 504, send `{status: 504, target: {key}}` with the original scan UUID idempotency key, or `target: {id}` for a known scan ID. To check an interrupted initial upload without reporting a gateway timeout, send only `{target: {key}}`. Returns the signed-in account’s current scan state, including recoverable failures, or 404. Requires the application origin and counts toward the scan request limit. No image or provider call. |
| `GET /scans/:id` | Read the attempt’s status, revision, candidates, album ID and retry instructions. |
| `POST /scans/:id/confirm` | Send `{musicbrainzId}` for a suggested match. For a private save send `{revision, details: {artist, title, year}}` with a four-digit year or null. A completed provisional scan returns `provisional` and null `verified`. Older clients can send `query` for a manual result. |
| `POST /scans/:id/retry` | Set `Idempotency-Key` to the scan’s current `revision` when `retry` is available. Send multipart `image` for an image retry or no body for metadata. When verification fails, the optional `retryCandidateId` identifies the match that will be retried. |

Completed scan responses can include one optional `feedback` object. Its `kind` is the current Library status (`have` or `want`) if saved. Otherwise the latest earlier scan of the same album in the account’s capture timeline supplies `sameDig` with UTC `scannedAt`, or `previousDig` with UTC `scannedAt` and nullable shop name `shop`. Missing feedback leaves the completed result unchanged.

Creation accepts capture times within the preceding 24 hours with five minutes of clock tolerance on either end. Invalid syntax returns 400. Missing or out-of-window values use confirmation time. Replay, retry and confirmation never revise it. History, shops and Digs display the resulting timeline. The optional `X-Expected-Account` header rejects a mismatch with the authenticated session. Saved uploads send `X-Saved-Cover: 1` to require the chosen provider to remain the default. Include this header on status and recovery requests for saved covers too. Both immediate and saved scan responses can include an unverified `suggestion` with artist and title. Optional `alternatives` are partial title matches. Confirm one explicitly by its MusicBrainz ID like other suggested candidates. A saved cover awaiting confirmation with no matches can return `retry: "image"` unless classified as unrelated.

For a one-cover override, send both `X-Scan-Provider` and `X-Expected-Billing-Mode` on creation only. Otherwise omit both. A successful `needs_confirmation` response can have no candidates. An optional `coverIssue` explains why. With artwork enabled, unconfirmed suggestions and album search results can include a `candidateArtwork` map from MusicBrainz release-group IDs to cover preview URLs. Preview images may be unavailable. For `unclear` or `unrecognized`, manual confirmation is available. For `not_a_cover`, confirmation returns 400 `NOT_A_COVER`. Start a new scan with a different image and a fresh key.

## Albums and insights

Use internal album UUIDs for `:id`. Only album and tag searches accept query parameters in this section.

| Request | Contract |
| --- | --- |
| `POST /albums/catalogue` | Send `{q}` for up to 20 verified artist/title matches or `{ids}` for up to ten release-group UUIDs. Send `{q, musicbrainzId, verificationId}` to verify a match and add it to History. Reuse the same verification UUID on retries. Omitting it starts a new verification. Returns an array of catalogue facts, album IDs and only the caller’s Library item IDs and statuses. No scan allowance is used. |
| `GET /albums/search` | Supply `q` or both `artist` and `title` (1–200 characters each). Returns [MusicBrainz candidates](../src/lib/metadata.ts). |
| `POST /albums/:id/verify` | Send `{}` on a visible provisional album visit to check the local catalog immediately and MusicBrainz only when due, or `{details: {artist, title, year}}` to correct details. Returns `{albumId}` with the verified ID if linked. |
| `GET /albums/:id` | Read saved details (null provenance and release-group ID for provisional albums), listening links, saved insights, `libraryItemId`, `libraryStatus`, the original Library `savedAt` timestamp (null if unsaved) and `hasScan`. |
| `GET /albums/:id/artwork` | Returns `{artworkUrl}` for an album available through a completed scan or Library item. Null when artwork is disabled or unavailable. |
| `POST /albums/:id/insights` | Send `{}` with `Idempotency-Key: automatic` initially. Use a fresh UUID for a deliberate retry. To refresh provisional insights after verification, send `{refreshRevision}` with the current unedited interpretation revision and a new UUID. Verified searches and Library-only albums are eligible. A cache miss for an unscanned album uses one hosted daily allowance slot when hosted billing is selected. When paused, a configured cache miss returns 503 `ENRICHMENT_PAUSED` without reserving usage. Compatible hits still succeed. |
| `PATCH /albums/:id/insights` | Send `{revision, changes}` with [changed fields](../src/lib/insights.ts) or `{revision, personal: null}` to restore. Stale revisions return 409. |
| `GET /albums/:id/related` | Returns `{items}` with categorized `sharedTags`, `sameCredit` and activity dates. The legacy `decade` field is always null. |
| `GET /tags?category=genres&q=shoe%20gaze&offset=0` | Authenticated search of active labels and aliases. Returns `{items: [{id, label}], next}`. |

Use one required `category` from `genres`, `subgenres`, `moods`, `characteristics` and `instrumentation`. Genres and subgenres share one dictionary. Search text `q` is optional, up to 80 characters. An empty search browses the category. Use the returned `next` offset for the next page of up to 20 options. Null marks the end. IDs are local dictionary UUIDs. Alias queries return the canonical option once. Responses exclude private labels and raw aliases. Unknown or repeated parameters return 400.

Interpretations include the [genre source](METADATA.md#release-group-genres) `genreSource` (`personal`, `musicbrainz` or `ai`). Community selections return an empty `subgenres` array and include `aiClassification` with the original AI genres and subgenres. The five main tag arrays contain canonical display labels. The corresponding `selections` arrays contain `{id, label}` pairs in the same order. Only these IDs can be submitted. When normalization, exclusion or overflow changes a section, `savedTags` supplies the five stored arrays for read-only inspection. Legacy data and `original` can contain up to twelve values per section.

### Editing a saved interpretation

Use the revision returned by the latest read. For example, this request changes the summary, clears moods and preserves every other field.

```json
{
  "revision": "02b85466-df3c-4c8f-a429-03eef007798a",
  "changes": { "summary": "A spare trio recording.", "moods": [] }
}
```

- Omit unchanged fields. Use `context: null` to clear context. Each supplied tag array replaces one entire section with zero to five **distinct active tag UUIDs** from this environment. For example, to select the first mood result, send `changes.moods = [items[0].id]`. Labels, aliases, MusicBrainz IDs, unknown IDs, inactive IDs and wrong categories are rejected. An invalid section rejects the complete edit with 400, including otherwise valid prose changes.
- Send both genre fields when changing a community classification to describe the desired pair. Use two empty arrays for an explicit full clear. Restoring with `personal: null` removes the entire selected personal version and returns the newly selected interpretation.
- A full `personal` object and `preserveGenres` are no longer accepted. Reload older clients before editing. The only supported `personal` value is null for restore.
- The server chooses the record from the authenticated account and provider settings. Clients cannot select another prompt, model or account.

## Digs

Authenticated `GET /digs` returns `{ digs, nextCursor, now }`. The [validated shapes](../src/lib/digs.ts) include UTC first and last scan times, nullable current expiry, shop, scan and distinct album counts, current Want and Have counts, matching count and newest-first items. Group completed photo scans and shop-assigned manual discoveries for this account before applying any filters. A change of branch (including null) or a gap of at least two hours separates visits.

- `view=home` returns the current visit if present and enough summaries for three recent completed visits. Use the first 20 current scans and up to four items per completed summary. Derive recent scans from completed summaries only. No paging.
- `view=archive` pages all visits. `view=shop&shopId=<uuid>` restricts visits to one branch. Optional `status=want` on shop selects only the latest occurrence per wanted album across that branch. Omit empty summaries. Both views preview up to four items per visit.
- `view=detail&anchor=<scan UUID>` resolves the visit containing an owned completed scan. Missing, deleted and inaccessible anchors return 404. Items include the current Library `status` when saved. Optional `status=want` or `status=have` selects the latest occurrence per matching album within this visit. A valid dig with zero matches still returns its summary.
- For archive, shop and detail use `limit` (1–20, default 20) and pass `nextCursor` unchanged as `cursor` with the same filters. Archive and shop page visits. Detail pages individual scans. Dig IDs refer to the first scan in the current grouping. Corrections can change membership.

## History and library

- `GET /shops` lists active branches with the account’s latest confirmed scan time per branch (`lastScan`, null if unused). Recent branches come first. Each row includes the country, a `contacts` object (empty until verified, with optional phone, email, website, Instagram, Facebook and Discogs fields), a stable slug, nullable `location` with numeric WGS84 `latitude` and `longitude` when verified, confirmed scan count (`discoveries`) and distinct currently wanted album count (`wanted`). No query parameters.
- `GET /shops/:id/scans` takes the branch UUID and accepts `limit`, `cursor`, `total=1` and optional `status=want`. Returns the same private page shape as History. Want selects the latest scan per wanted album at this branch before pagination.
- `GET /albums/:id/shops` groups the account’s confirmed encounters by branch, including inactive branches and a null group for unassigned scans. Each scan includes its `id`, `scannedAt` and `digScans`, the total confirmed scans across all albums in that visit. Use the scan ID as the dig detail anchor. No query parameters. Unassigned manual discoveries have `digScans: 0` and no dig link. Returns an empty list without matching encounters.
- `POST /albums/:id/shops` accepts `{libraryItemId, shopId}` for a verified Library-only album and an active shop. It creates a private encounter dated to the Library save. Existing History must be edited through the individual entry.
- `GET /scans` includes the shop label or null and marks standalone verified searches with `manualSearch: true`. These entries can be deleted or assigned a shop. `PATCH /scans/:id` takes and returns `{shopId: UUID | null}` for an owned completed scan. Retry and confirmation cannot reassign a shop. A new scan with an unavailable shop returns 400 `INVALID_SHOP` before recognition.

- `GET /scans` and `GET /library` accept `q`, `limit` (1–100, default 20) and `cursor`. Pass `nextCursor` unchanged with the same search and filter until null. Each item includes `artworkUrl`, which is null when artwork is disabled or unavailable.
- On the first request, send `total=1` for the total number of matching entries in the signed-in account. Cursor requests omit the count. The dashboard’s `page` URL parameter represents loaded batches of 20 and is used only by the browser.
- `GET /library` also accepts an optional `status` of `want` or `have`. Omit it for all items. Each library item includes its status.
- `POST /library` accepts `{albumId, status}` for an album in History or `{albumId, musicbrainzId, status}` for a verified catalogue pair. A new entry returns 201. Repeated saves return the existing entry unchanged with 200.
- `PATCH /library/:id` accepts `{status}` for the library entry ID. Both writes return `{id, albumId, status, savedAt, updatedAt}`.
- `DELETE /scans/:id` and `DELETE /library/:id` take the corresponding record ID, not the album ID.

## Provider settings

- `GET /providers` lists availability and credential status.
- `POST /providers/credentials` accepts `{provider, apiKey}`. Remove a key with `DELETE /providers/credentials/:provider`.
- `GET /settings` reads preferences. `PATCH /settings` requires both `preferredProvider` (`openai` or `gemini`) and `billingMode` (`hosted` or `byok`).
- `GET /usage` returns `{limit, used, resetAt, hostedAvailable}`. A null limit means hosted scans are disabled.

## Optional album credit refresh

`POST /albums/:id/credits` accepts an empty JSON object from the same origin. Requires a session and access through a completed scan or Library item. Five refresh requests per account per rolling minute. Returns 404 when fetching is disabled or the album is inaccessible. Returns a private, uncached view with `details`, `stale` and `refresh`. Details are null when display is disabled or no safe reference is available. The response can contain previously saved details after an upstream failure.

Related items can include `connection` with both release IDs, credited people and works. Sound matches still require at least two shared tag categories. Connection-only items have an empty `sharedTags` array and require qualifying evidence. The response contains at most three distinct albums.
