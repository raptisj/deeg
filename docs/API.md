# API contracts (proposed implementation detail)

JSON responses except multipart scan input. All application endpoints require Better Auth session. Resolve owner from session, not body. Use Zod validation. Return consistent `{error:{code,message,retryable},requestId}` without raw provider details. Cursor pagination for history/bookmarks; default 20, bounded maximum (proposed 100). UTC ISO timestamps.

| Method | Path | Contract |
|---|---|---|
| POST | /api/scans | multipart image + idempotency key; selected provider/mode from settings or validated override; return scan status, candidates or album ID |
| GET | /api/scans | cursor, limit, q; user's confirmed history |
| GET | /api/scans/:id | own attempt status, candidates, album and safe error |
| POST | /api/scans/:id/confirm | selected candidate MBID; verify candidate or independently validate manual choice; enrich and complete |
| POST | /api/scans/:id/retry | retry recoverable enrichment/verification; new image required if recognition must rerun |
| DELETE | /api/scans/:id | delete own scan only; 204 |
| GET | /api/albums/search | artist/title or q; rate-limited MusicBrainz candidates |
| GET | /api/albums/:id | verified metadata, provenance, labeled insights and listening links |
| GET | /api/albums/:id/related | up to three related prior albums, explanation and last scan/save timestamp |
| GET | /api/bookmarks | cursor, limit, q; own bookmarks |
| POST | /api/bookmarks | albumId; idempotent upsert |
| DELETE | /api/bookmarks/:id | delete own bookmark; 204 |
| GET | /api/providers | enabled providers and credential-present status only |
| POST | /api/providers/credentials | provider and API key; validate then encrypt; return status only |
| DELETE | /api/providers/credentials/:provider | delete own credential; 204 |
| GET/PATCH | /api/settings | read/update validated provider and billing mode |
| GET | /api/usage | hosted allowance, usage and reset time |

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
| GET `/api/usage` | `{limit, used, resetAt}` for the current UTC day. Limit is null when hosted usage is unavailable. |

No generation endpoint is exposed. Scan, album details and personal discovery contracts remain proposals.

## Phase 4 metadata search

`GET /api/albums/search` requires a verified session. Supply either `q` or both `artist` and `title`. Each field accepts 1–200 trimmed characters. Duplicate, unknown, mixed and incomplete parameters return 400. The server derives the account from the session and sends only the search terms to MusicBrainz.

A 200 response contains `{candidates: [{musicbrainzId, title, artist, firstReleaseDate}]}`. Results are deduplicated by release-group MBID. The date may be null or partial. No matches return an empty array. Responses are private and non-cacheable by browsers. Errors include a request ID and use the standard envelope. Expect 401 for a missing verified session, 429 for local limits, 502 for invalid provider data, 503 for unavailable configuration or service, and 504 for timeouts.

Verification is internal. There is no public album creation, scan confirmation or album details endpoint in Phase 4.
