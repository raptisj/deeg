# API contracts (proposed implementation detail)

JSON responses except multipart scan input. All application endpoints require Better Auth session. Resolve owner from session, not body. Use Zod validation. Return consistent `{error:{code,message,retryable},requestId}` without raw provider details. Cursor pagination for history/bookmarks; default 20, maximum 100. UTC ISO timestamps.

| Method | Path | Contract |
|---|---|---|
| POST | /api/scans | multipart image + idempotency key; optional recognition provider, saved billing mode; return scan status, candidates or album ID |
| GET | /api/scans | cursor, limit, q; user's confirmed history |
| GET | /api/scans/:id | own attempt status, candidates, album and safe error |
| POST | /api/scans/:id/confirm | selected candidate MBID; verify candidate or independently validate manual choice and complete |
| POST | /api/scans/:id/retry | retry verification or resubmit image if recognition must rerun |
| DELETE | /api/scans/:id | delete own scan only; 204 |
| GET | /api/albums/search | artist/title or q; rate-limited MusicBrainz candidates |
| GET | /api/albums/:id | verified metadata, provenance, labeled insights and listening links |
| POST | /api/albums/:id/insights | explicitly request a private interpretation for a confirmed album |
| GET | /api/albums/:id/related | up to three related prior albums, explanation and last scan/save timestamp |
| GET | /api/bookmarks | cursor, limit, q; own bookmarks |
| POST | /api/bookmarks | albumId; idempotent upsert |
| DELETE | /api/bookmarks/:id | delete own bookmark; 204 |
| GET | /api/providers | enabled providers and credential-present status only |
| POST | /api/providers/credentials | provider and API key; validate then encrypt; return status only |
| DELETE | /api/providers/credentials/:provider | delete own credential; 204 |
| GET/PATCH | /api/settings | read/update validated provider and billing mode |
| GET | /api/usage | personal hosted scan allowance, reset time and service availability |

Better Auth owns `/api/auth/[...all]`; use its supported handlers.

## Status semantics

200 reads and completed operations; 201 new scan/bookmark; 204 deletes; 400 invalid input; 401 no session; 404 missing/not-owned resource; 409 invalid scan transition or conflicting idempotency reuse; 413 upload too large; 429 rate/quota limit; 502/503 provider errors; 504 timeout. For ambiguous scan return successful response with `needs_confirmation`, not generic error. Do not return 202 unless an actual durable processing mechanism exists.

Proposed scan response: `{id,status,albumId,candidates:[{musicbrainzId,title,artist,firstReleaseDate}],error}`. Do not include image data, provider secrets or other users' history. Confirmed album responses distinguish facts from AI insights. Validate external URL schemes/hosts and encode search parameters.

## Implemented Phase 3 settings endpoints

All six operations require a verified session. Mutations require the exact configured Origin. POST and PATCH accept JSON objects up to 8 KiB and reject extra fields. Responses are private and non-cacheable. Errors use the envelope above and responses include `X-Request-Id`.

| Operation | Request and result |
| --- | --- |
| GET `/api/providers` | Array of `{provider, byok, hosted, hasCredential}` availability flags |
| POST `/api/providers/credentials` | `{provider, apiKey}` validates and replaces the owner's key, returning only `{provider, hasCredential:true}` |
| DELETE `/api/providers/credentials/:provider` | Idempotent removal, 204. Leaves the selected mode unchanged. |
| GET `/api/settings` | `{preferredProvider, billingMode}` with null values until selected |
| PATCH `/api/settings` | Both fields required. Provider is `openai` or `gemini` and mode is `byok` or `hosted`. Returns the saved selection. |
| GET `/api/usage` | `{limit, used, resetAt, hostedAvailable}` for the signed-in account. The personal limit is null when hosted AI is disabled. Service availability is independent of the personal count. |

For a new hosted scan, check the personal daily limit first. HTTP 429 with `QUOTA` means the account reached its daily scan limit. `HOSTED_UNAVAILABLE` means hosted AI cannot accept another request. Scan responses prefix these codes with `AI_`. Other rate limits remain separate. Only personal counts and the UTC reset time are returned alongside the availability flag. Shared usage, costs and financial limits stay server-side.

No general-purpose generation endpoint is exposed. See [personal discovery](#phase-7-personal-discovery) for the account lists.

## Phase 4 metadata search

`GET /api/albums/search` requires a verified session. Supply either `q` or both `artist` and `title`. Each field accepts 1–200 trimmed characters. Duplicate, unknown, mixed and incomplete parameters return 400. The server derives the account from the session and sends only the search terms to MusicBrainz.

A 200 response contains `{candidates: [{musicbrainzId, title, artist, firstReleaseDate}]}`. Results are deduplicated by release-group MBID. The date may be null or partial. No matches return an empty array. Responses are private and non-cacheable by browsers. Errors include a request ID and use the standard envelope. Expect 401 for a missing verified session, 429 for local limits, 502 for invalid provider data, 503 for unavailable configuration or service, and 504 for timeouts.

Verification is internal to the scan service. There is no direct album creation endpoint.

## Phase 5 scanning

The four operations below require a verified session. The server scopes every attempt to that account, rejects extra multipart or confirmation fields, checks the exact configured Origin on POST and permits ten POST attempts per account per rolling minute on the single server. A missing or foreign scan returns 404. Responses use private no-store headers and a request ID.

| Operation | Input | Result |
| --- | --- | --- |
| POST `/api/scans` | UUID `Idempotency-Key` header and multipart form with exactly one `image` file | 201 for a new successful attempt. Reuse the key for transport retries of the same cover. A replay returns current state without dispatching identification again. |
| GET `/api/scans/:id` | Attempt UUID | Current state. An interrupted attempt past its deadline becomes a recoverable failure on access. |
| POST `/api/scans/:id/confirm` | JSON `{musicbrainzId}` or `{musicbrainzId, query}` | The ID must be among the saved choices or the results of an independent server search for the manual query. The server verifies the selected identity before saving. |
| POST `/api/scans/:id/retry` | Set `Idempotency-Key` to the failed attempt's current `revision`. Send a multipart image only for an image retry. | A metadata retry resumes catalog search or verification. A recognition retry incurs a new AI attempt. A consumed revision returns current state or a concurrent transition conflict. |

For one cover, send both `X-Scan-Provider` (`openai` or `gemini`) and `X-Expected-Billing-Mode` (`hosted` or `byok`) on creation. Omitting both uses saved settings. Invalid or incomplete pairs return 400. Billing mode comes from the authenticated account and a mismatch stops recognition before dispatch. The original choice is retained for retries. Replaying a creation key returns the existing attempt. The optional `recognitionProvider` response field reports which provider completed cover analysis, including when a manual match is needed.

A scan response contains `id`, `revision`, `status`, `albumId`, `candidates`, `verified`, `retry` and `error`. The two metadata fields contain only MusicBrainz facts. AI hints are private to the server. The retry value is `image`, `metadata` or null. Failed operations after attempt creation include the scan state alongside the safe error and request ID. Invalid uploads fail before recognition. Poll the status endpoint after an interrupted request if the ID is known.

Identification with no suggestions returns `needs_confirmation` and an empty list for manual search. Automatic selection requires a single high-confidence suggestion, one catalog result, matching artist and title and a matching year when the suggestion supplied one. Every selection still passes through MusicBrainz verification. Completion records the verified album ID and timestamp. This phase does not implement enrichment, scan listing or deletion.

## Phase 6 album details

Album routes use a verified session and an internal album UUID. They reject query parameters. Responses are private and non-cacheable with an `X-Request-Id`. Invalid input returns 400. A missing album, invalid provenance or absence of both a completed scan and a bookmark for this account returns 404.

- GET `/api/albums/:id` returns `{id, musicbrainzId, artist, title, firstReleaseDate, fetchedAt, provenance, links, insights, bookmarkId, hasScan}`. Dates retain their original precision or null. Insights are null when no valid matching entry exists. This operation never calls an external provider.
- POST `/api/albums/:id/insights` requires the configured Origin, an `Idempotency-Key` of `automatic` for the initial attempt or a UUID for a deliberate retry, and an empty JSON object. The server maps `automatic` to a stable UUID per owner, album and interpretation version. The server selects the latest completed scan for this account and album. Bookmark-only access returns 409 `SCAN_REQUIRED` on POST. Matching cached insights remain available via GET. The response is the interpretation with `label`, `summary`, nullable `context`, five tag arrays, `provider`, `model`, `promptVersion` and UTC `createdAt`. A cache hit returns 200 without reserving usage.

Reuse the key after a network interruption. If a reservation exists without a cached result, a replay cannot dispatch again and may return 409. A deliberate new attempt uses a new UUID. Other failures include unavailable settings (409), rate or quota limits (429), invalid or refused output (502), outages (503) and timeout (504). The verified scan stays completed throughout.

### Editing interpretations

- Album reads and generation return the effective interpretation with a UUID `revision` and an `original` field. The latter is null until edited, then holds the original AI summary, context and five tag groups. The generation metadata describes the original.
- PATCH `/api/albums/:id/insights` accepts up to 32 KiB of JSON with exactly `{revision, personal}`. Send a full summary, nullable context and five tag arrays inside `personal`, or null to restore the AI version. The configured Origin and verified session are required. Responds with the saved interpretation. Missing access or interpretation returns 404. Stale revisions return 409. No usage is reserved.
- GET `/api/tags` requires a verified session and no query parameters. Returns up to 1,000 category/name suggestions from curated alias targets and the account’s scanned or bookmarked albums. Free-form tags can be entered without a suggestion.

## Phase 7 personal discovery

All routes require a verified account and return private, no-store responses with a request ID. Mutations check the exact Origin. Unknown and duplicate parameters, invalid IDs and unexpected mutation inputs return 400. Missing or foreign records return 404.

| Operation | Contract |
| --- | --- |
| GET `/api/scans` | Confirmed scan events in descending confirmation order, including repeat scans |
| GET `/api/bookmarks` | Saved albums in descending save order |
| POST `/api/bookmarks` | JSON `{albumId}` with an internal UUID. A new bookmark requires an owned completed scan and returns 201. Repeating the operation returns 200 with the original `{id, albumId, savedAt}`. |
| DELETE `/api/scans/:id` | Empty body. Removes one confirmed scan by scan UUID and returns 204. Bookmarks remain. |
| DELETE `/api/bookmarks/:id` | Empty body. Removes one bookmark by bookmark UUID and returns 204. History remains. |

List parameters are optional. Supply `q` for a literal, case-insensitive substring of artist and title (1–200 trimmed characters), `limit` for 1–100 entries (default 20) and `cursor` for the next page. Return the previous `nextCursor` unchanged with the same search. Null marks the last page. Each response contains `{items, nextCursor}`. Items contain `id` (scan or bookmark UUID), `albumId`, `artist`, `title`, `firstReleaseDate` and `timestamp` (UTC confirmation or save time). The UUID breaks timestamp ties.

## Phase 8 related discoveries

GET `/api/albums/:id/related` accepts an internal album UUID and no query parameters. The verified session must own a completed scan or bookmark for the target. The response is private and non-cacheable with an `X-Request-Id`. Invalid input returns 400, an absent session returns 401, and a missing, inaccessible or unverified target returns 404.

A successful response contains `{items: [{albumId, title, artist, explanation, scannedAt, savedAt}]}`. The timestamps are the latest completed scan and bookmark time in UTC, each nullable. At least one is present. The list has zero to three distinct entries, excludes the target and contains no internal scores, raw insight records or account identifiers. Missing evidence returns 200 with an empty list. No request can trigger generation through this endpoint.
