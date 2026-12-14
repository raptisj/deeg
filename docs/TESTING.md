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

Planned CI gates: frozen pnpm install, lint, typecheck, Vitest, Playwright, production build. Report skipped tests explicitly. Real iOS Safari and Android Chrome camera/install testing required in addition to browser automation.

Beta metrics in PRD are targets, not verified claims. Use labeled recognition test set and human relevance review; record sample size, accuracy, p50/p95 latency, cost and failures. Avoid cherry-picking easy covers.
