# Implementation roadmap

Phases 1 through 8 are implemented and verified locally. Phase 9 is in progress. The PWA and local checks are complete. Production release remains on hold.

## Phase 1 — Foundation
- [x] Inspect existing repository, preserve existing work, pin supported Node/pnpm and dependency versions.
- [x] Initialize Next.js App Router/TypeScript, Tailwind and shadcn/ui.
- [x] Add responsive shell, route structure, lint/typecheck scripts, Vitest/Playwright scaffolding and CI.
- [x] Add Docker Compose local PostgreSQL, env validation skeleton, .gitignore and official AGPL-3.0 license.
- [x] Update README with tested setup commands.

Local verification on 2026-12-14 passed frozen installation, lint, typecheck, 8 Vitest tests, production build, 6 Chromium tests across desktop and mobile layouts, a development server smoke test and a PostgreSQL health check and query. The GitHub Actions workflow has not run remotely. The original public previews are now behind the Phase 2 session checks.

## Phase 2 — Database and auth
- [x] Configure Drizzle and generate Better Auth four core tables; add app schema and migrations.
- [x] Implement Google and email/password, verification/reset through Resend; protected routes.
- [x] Test migrations and owner isolation.

On 2026-12-15, added [optional local email verification](SETUP.md#local-password-testing) and an Account reminder. Local checks passed for password access without a sender and verification with an in-memory sender. Production requires verified email by default. See the [private testing override](deployment.md).

Local verification on 2026-12-14 passed frozen installation, migration metadata checks, lint, typecheck, 17 unit tests, 6 PostgreSQL integration tests, the production build and 12 Chromium tests. Reviewed both SQL migrations and applied them to local PostgreSQL. Reapplication preserved the 12 tables. Tested OAuth initiation and callback configuration, captured email links and mocked Resend. Live Google consent, email delivery and remote CI remain unverified.

## Phase 3 — AI infrastructure
- [x] Implement OpenAI/Gemini adapters and Zod contracts.
- [x] Implement BYOK encryption/settings, hosted quotas, usage accounting and provider error handling.
- [x] Build mocks and provider contract tests.

Local verification on 2026-12-14 passed frozen installation, dependency and migration checks, lint, typecheck, 29 unit tests, 9 PostgreSQL integration tests, the production build and 16 Chromium tests. Applied and reapplied the additive reservation migration. Both SDKs used mocked HTTP responses. Live provider access, benchmark results, models, timeout, pricing and hosted limits remain unverified or undecided. Hosted AI stays disabled by default.

## Phase 4 — Metadata
- [x] Review MusicBrainz terms and implement release-group search, verification, provenance, caching and single-instance throttling.
- [x] Generate Spotify, YouTube and Bandcamp search links. Keep third-party artwork disabled pending rights clearance.

Local verification on 2026-12-14 passed frozen installation, migration metadata checks, lint, typecheck, 47 unit tests, 14 PostgreSQL integration tests, the production build and 20 Chromium tests. A repeat integration run passed. HTTP responses were mocked. [MusicBrainz terms and artwork restrictions](METADATA.md) were reviewed. Live API behavior, hosted eligibility, cache expiry policy and artwork permission remain open. No scanning or album UI was added.

## Phase 5 — Scanning
- [x] Camera/gallery, compression and validation; temporary processing only.
- [x] Recognition pipeline, persisted status, candidate confirmation, manual lookup and retries.
- [x] Per-cover provider choice, preview, hosted allowance and recognition attribution. Verified locally with mocked AI, PostgreSQL and desktop and mobile Chromium on 2026-12-15.

Local verification on 2026-12-14 passed frozen installation, peer dependency and migration checks, lint, typecheck, 54 unit tests, 22 PostgreSQL integration tests, the production build and 22 Chromium tests across desktop and mobile layouts. Tests used synthetic images and mocked providers. Physical camera capture, live provider calls and remote CI remain unverified. [Local image limits](SETUP.md#image-limits) require explicit configuration in production. Phase 5 ends with a verified release group.

## Phase 6 — Album experience
- [x] Generate and cache labeled insights; album details and listening links.
- [x] Handle incomplete enrichment and provider outages.

Local verification on 2026-12-14 passed frozen installation, peer dependency and migration checks, lint, typecheck, 56 unit tests, 28 PostgreSQL integration tests, the production build and 24 Chromium tests across desktop and mobile layouts. Reviewed and applied [migration 0003](DATABASE.md#phase-6-migration) to local Compose and verified the account-specific constraint. The [album page](SETUP.md#album-details) loads verified facts and search links independently of on-demand AI generation. Tests used mocked providers and seeded records. Live output quality, costs, physical devices and remote CI remain unverified.

## Phase 7 — Personal discovery
- [x] History/search/delete, bookmarks/search/remove, cross-device synchronization and isolation tests.

Local verification on 2026-12-15 passed frozen installation, peer dependency and migration checks, lint, typecheck, 58 unit tests, 33 PostgreSQL integration tests, the production build and 28 Chromium tests across desktop and mobile layouts. Reviewed and applied [migration 0004](DATABASE.md#phase-7-migration) to local Compose. [History and bookmarks](SETUP.md#history-and-bookmarks) sync on opening or refocusing a list. Independent browser sessions verified synchronization and account isolation. Physical devices and remote CI remain unverified.

## Phase 8 — Similarity
- [x] Normalize attributes, implement weighted scoring and deterministic explanations.
- [x] Tune provisional relevance threshold on labeled synthetic examples; test deduplication and empty states.

Local verification on 2026-12-15 passed frozen installation, peer dependency and migration checks, lint, typecheck, 69 unit tests, 36 PostgreSQL integration tests, the production build and 28 Chromium tests across desktop and mobile layouts. The [similarity engine](AI.md#similarity) requires two shared musical categories and uses a provisional cutoff of 33 based on [16 synthetic calibration pairs and six additional checks](TESTING.md#phase-8-coverage). Real listener relevance, large-library performance and remote CI remain unverified.

## Phase 9 — PWA and production
- [x] Add manifest, app icons and a service worker with a static public offline fallback.
- [x] Run local quality gates and verify Chromium installation metadata, offline recovery and cache isolation.
- [x] Document launch requirements, release checks and rollback in [PROD.md](PROD.md).
- [ ] Verify home-screen installation, camera, gallery and worker upgrades on real iOS and Android devices.
- [ ] Benchmark models and costs; approve quotas, global spend ceiling and image limits.
- [ ] Confirm licensing, privacy and retention policies; configure DigitalOcean FRA1, migrations, secrets, backups and email.
- [ ] Verify remote CI and hosted quality gates, run the private beta and record measured outcomes.

Local verification on 2026-12-15 passed frozen installation, peer dependency and migration checks, lint, typecheck, 73 unit tests, 36 PostgreSQL integration tests, the production build and 32 desktop and mobile Chromium tests. Real-device installation, paid provider benchmarks, staging, remote CI and private beta remain unverified. No infrastructure was provisioned and no production deployment was attempted.

## Album tags and personal corrections

- [x] Tag phase 1 introduced shared tag IDs within each category, seeded aliases and migrated existing owned interpretations.
- [x] Tag phase 2 added private tag and text editing, suggestions, original preview and restore. Related discoveries use the account’s effective tags.

On 2026-12-15 the local migration, Drizzle checks, lint, typecheck, 86 unit tests, 40 PostgreSQL integration tests, the Webpack production build and 32 desktop and mobile Chromium tests passed. Tag browsing and library filters remain outside these two phases.

## Open decisions

Versions for future dependencies and model choices; MusicBrainz hosted eligibility and cache expiry; artwork rights/source; hosted quotas and global budget; production similarity threshold after human review; production image size/dimensions and timeout; retention policy; domain/branding; exact deployment sizing. Do not silently resolve major changes. These do not prevent foundation setup.
