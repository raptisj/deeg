# Implementation roadmap

Phase 1 is implemented and verified locally. Phase 2 and later phases are pending.

## Phase 1 — Foundation
- [x] Inspect existing repository, preserve existing work, pin supported Node/pnpm and dependency versions.
- [x] Initialize Next.js App Router/TypeScript, Tailwind and shadcn/ui.
- [x] Add responsive shell, route structure, lint/typecheck scripts, Vitest/Playwright scaffolding and CI.
- [x] Add Docker Compose local PostgreSQL, env validation skeleton, .gitignore and official AGPL-3.0 license.
- [x] Update README with tested setup commands.

Local verification on 2026-12-14 passed frozen installation, lint, typecheck, 8 Vitest tests, production build, 6 Chromium tests across desktop and mobile layouts, a development server smoke test and a PostgreSQL health check and query. The GitHub Actions workflow has not run remotely. All screens are public shell previews without user data.

## Phase 2 — Database and auth
- [ ] Configure Drizzle and generate Better Auth four core tables; add app schema and migrations.
- [ ] Implement Google and email/password, verification/reset through Resend; protected routes.
- [ ] Test migrations and owner isolation.

## Phase 3 — AI infrastructure
- [ ] Implement OpenAI/Gemini adapters and Zod contracts.
- [ ] Implement BYOK encryption/settings, hosted quotas, usage accounting and provider error handling.
- [ ] Build mocks and provider contract tests.

## Phase 4 — Metadata
- [ ] Confirm MusicBrainz terms; implement release-group search/verification, provenance, cache, shared throttle for single instance.
- [ ] Generate verified direct or search listening links; resolve artwork rights before displaying third-party art.

## Phase 5 — Scanning
- [ ] Camera/gallery, compression and validation; temporary processing only.
- [ ] Recognition pipeline, persisted status, candidate confirmation, manual lookup and retries.

## Phase 6 — Album experience
- [ ] Generate and cache labeled insights; album details and listening links.
- [ ] Handle incomplete enrichment and provider outages.

## Phase 7 — Personal discovery
- [ ] History/search/delete, bookmarks/search/remove, cross-device synchronization and isolation tests.

## Phase 8 — Similarity
- [ ] Normalize attributes, implement weighted scoring and deterministic explanations.
- [ ] Tune relevance threshold on labeled examples; test deduplication and empty states.

## Phase 9 — PWA and production
- [ ] Manifest/icons/service worker and real-device testing.
- [ ] Benchmark models and costs; approve quotas, global spend ceiling and image limits.
- [ ] Confirm licensing, privacy and retention policies; configure DigitalOcean FRA1, migrations, secrets, backups and email.
- [ ] Run full quality gates and private beta; record measured outcomes.

## Open decisions

Versions for future dependencies and model choices; MusicBrainz hosted eligibility; artwork rights/source; hosted quotas and global budget; similarity threshold; image size/dimensions and timeout; retention policy; domain/branding; exact deployment sizing. Do not silently resolve major changes. These do not prevent foundation setup.
