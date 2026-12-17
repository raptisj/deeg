# Testing and quality gates

Vitest for unit/integration; Playwright for E2E. Use isolated PostgreSQL test DB and mocked external providers in CI. Never use production keys or real paid requests in default tests. Live provider benchmark is opt-in. Test migrations on empty database and upgrade fixture.

| Area | Required coverage |
|---|---|
| Auth | signup/login/logout, email verification/reset, Google flow configuration, session expiry, unauthorized requests |
| Recognition | correct candidate, unknown/ambiguous, malformed AI result, upload validation, retry and manual correction |
| Metadata | canonical release group, partial dates, rate limit/retry, cache hit, concurrent duplicate creation, unavailable provider |
| Enrichment | schema validation, unknown facts, provider outage, provenance, cache reuse, no repeated charge on idempotent retry |
| Credentials | encryption/decryption, unique nonce, tampering, deletion, no plaintext response, BYOK failure never charges hosted |
| Quotas | concurrent reservations, limit reached, provider error accounting, global ceiling |
| History/bookmarks | repeat scans, unique bookmarks, deletion independence, search/pagination, multi-device sync |
| Similarity | normalization, missing fields, threshold, deduplication, exclude current, stable tie-break, honest explanations |
| Isolation | other user's scans/bookmarks/settings/credentials inaccessible |
| PWA | installability, responsive layout, camera/gallery fallback, offline shell, no private caching |

Configured CI gates include frozen pnpm install, lint, typecheck, Vitest, isolated PostgreSQL integration tests, production build and Playwright. Report skipped tests explicitly. Real iOS Safari and Android Chrome camera/install testing required in addition to browser automation.

Beta metrics in PRD are targets, not verified claims. Use labeled recognition test set and human relevance review; record sample size, accuracy, p50/p95 latency, cost and failures. Avoid cherry-picking easy covers.

## Phase 2 coverage

Run the [local checks](../README.md#checks). The database wrapper connects only to Compose on loopback, creates a randomly named database for each suite and removes it on exit. It replaces the application connection and provider settings for test processes. Do not run these suites against production infrastructure.

- Stop any running `pnpm dev` in this checkout to release the Next.js development lock. Run `node scripts/test-db.mjs local-auth` separately to test development signup, sign-out, password login, API access and Settings without Resend. After building, run `node scripts/test-db.mjs password-only` for the same flow in production mode with `REQUIRE_EMAIL_VERIFICATION=false` and no Google or Resend credentials. The integration suite uses an in-memory sender to verify the manual link and reject a different address.
- Unit tests cover configuration validation and mock the Resend HTTP boundary.
- Integration tests migrate an empty database through the auth migration, insert an existing identity, apply the application migration and repeat migration. They exercise verification, reset, session revocation and expiry, Google authorization URL construction, origin checks, throttling, cross-owner reads and deletes, and database constraints.
- Playwright applies all migrations to an empty database and tests the production build with mobile and desktop Chromium. Mail-producing signup and recovery requests use Better Auth with an in-memory sender. Verification and reset links, sign-in and logout run through Next.js. The browser suite also checks keyboard navigation, protected pages and disallowed auth requests.

Live OAuth consent and actual email delivery require configured accounts and a separate authorized smoke test. Never include full links, cookies or credentials in test reports.

## Phase 3 coverage

Vitest runs the actual SDK request builders against mocked HTTP responses. Cases include malformed and oversized JSON, refusals, rate limits, invalid credentials, timeout cancellation and versioned provenance. Encryption tests cover nonce uniqueness, authenticated context, tampering and wrong keys. PostgreSQL tests exercise verified owners, concurrent credential validation and quota reservations, duplicate request IDs, cost reconciliation and BYOK failure. Playwright checks protected endpoints and saved AI settings on both layouts. The test wrapper overrides AI environment settings with fixtures. Default tests make no live AI requests.

## Phase 4 coverage

Metadata unit tests mock the HTTP boundary and use a fake clock for serialization, spacing, bounded retries and both Retry-After formats. Fixtures cover literal search escaping, malformed and empty results, partial dates, artist credits, duplicate MBIDs, provider failure and encoded listening searches.

PostgreSQL integration tests exercise cache hits, owner-specific throttling, identity mismatches, concurrent verification, independent upserts, stale refreshes and preservation of existing data during outages. Playwright checks session enforcement, malformed parameters and missing provider configuration. The test wrapper clears MusicBrainz configuration to avoid live requests.

## Phase 5 coverage

Unit tests exercise JPEG, PNG and WebP decoding, metadata removal, malformed files, size and pixel limits, stream bounds, deadlines and production configuration. PostgreSQL tests cover owner isolation, idempotency, exact and ambiguous matches, manual selection, failures, retries and usage accounting with mocked providers.

Chromium tests on both layouts submit a synthetic image through the real upload and retry routes with an unconfigured AI account. Manual search and confirmation responses are intercepted for the browser flow. Integration tests exercise the server confirmation logic separately. Physical camera capture, operating-system photo pickers and live provider recognition still need authorized device testing.

## Phase 6 coverage

Both provider adapters reject blank summaries and invalid release dates. PostgreSQL tests cover migration with an existing unowned insight, ownership and provenance checks, concurrent generation, repeat scans, model and prompt changes, unavailable credentials, malformed output, timeout recovery, duplicate request IDs, hosted reservations and per-account throttling.

Playwright tests the scan-to-album link and uses an isolated album fixture to check authenticated reads, origin enforcement, incomplete metadata, external link safety, unavailable AI settings, retry with a seeded cache entry, escaped model text and reload on desktop and mobile layouts. No live AI or music service is required.

## Phase 7 coverage

Unit tests check list parameters, cursor precision and strict bookmark input. PostgreSQL tests cover repeat scans, timestamp ties, paging after deletion, microsecond ordering, literal search, concurrent saves, account isolation, independent removal, cached insight access and daily quota preservation after usage detachment.

Playwright creates two independent Better Auth sessions for one account and a third for another account in isolated Chromium contexts. The test server and test identities use production cookie settings. Desktop and mobile runs exercise recent scans, list search, bookmark creation and removal, delete confirmation, Origin checks, empty and unexpected DELETE bodies, foreign requests, refresh on focus, reload and bookmark-only album access. These tests simulate devices and do not measure real-device synchronization latency.

## Phase 8 coverage

Run `pnpm exec vitest run tests/similarity.test.ts` to reproduce the [synthetic comparison](../tests/similarity-examples.ts). The fixture labels express the intended behavior for clear, weak and sparse musical overlap. They were authored for development and contain no user data.

With the two-category minimum fixed, the test evaluates integer cutoffs 0–100 against 16 labeled pairs (eight positive, eight negative). F1, the harmonic mean of precision and recall, is highest throughout 31–35. The middle cutoff of 33 classifies all 16 calibration pairs and all six separate synthetic checks as labeled. These small constructed sets cannot estimate real listener relevance. The PRD’s 80% human-review target remains unverified.

Unit tests also cover spelling variants, missing attributes, weighted overlap, honest explanations, self-exclusion and stable ordering. PostgreSQL cases cover repeat scans, bookmark-only access, older entries beyond a list page, deletion, isolation and mismatched or invalid cache entries. Chromium exercises authentication, empty states, link navigation and rendering after insights become available on desktop and mobile layouts.

## Phase 9 coverage

Worker unit tests execute the shipped script against isolated cache and network boundaries. They cover unmarked responses, HTTP errors, credential omission, ignored request types, network failure and removal of obsolete app caches only. Production Playwright tests inspect the manifest, image dimensions, worker scope and Chromium installability errors. They exercise offline navigation, failed API calls and reconnection. The authenticated scanner flow verifies the sole Cache Storage entry after uploads and private navigation.

See [local PWA checks](SETUP.md#testing-the-pwa) and [release evidence](PROD.md). Automated browser checks do not establish device installation, camera behavior, live provider quality or production readiness.

## Dashboard request handling

`tests/queries.test.ts` exercises the real TanStack Query client with mocked HTTP responses. Cases cover cursor and filter separation, account cache isolation, invalidation, concurrent read deduplication, abort propagation, no offline mutation replay, recoverable scan failures and deletion errors. Existing Playwright flows exercise the dashboard with a production build, including cross-session focus refresh and the static-only service worker.

## Album artwork

Run `pnpm test:e2e` with the default disabled flag and `TEST_COVER_ART=true pnpm test:e2e` for the enabled path. Both use isolated albums and no live archive calls. The enabled run seeds a fresh URL and intercepts the image in Playwright. The test server has no MusicBrainz user agent for uncached lookups.
