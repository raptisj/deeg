# Shipping deeg

**Release status — on hold.** The app has been tested locally. No production deployment, paid benchmark, live beta or resource provisioning is authorized by this checklist. Leave hosted AI disabled. Use a separate staging environment and obtain explicit approval before spending money, inviting participants or changing production.

Use this document for every release alongside [setup](SETUP.md), [deployment architecture](DEPLOYMENT.md), [security](SECURITY.md) and [tests](TESTING.md). Record the release commit, responsible person, timestamp, decision and link to sanitized evidence for each gate. A missing decision or failed check keeps that gate open. Do not copy secrets, session links, user records or photos into release notes.

## 1. Decisions before provisioning

- [ ] Assign a release owner, privacy and security contacts, a database recovery owner and an incident contact. Agree on support, maximum downtime, tolerable data loss, alert thresholds and rollback authority.
- [ ] Approve branding, icon, domain, DNS ownership, public support address and the exact HTTPS origins for staging and production. Keep staging data, provider projects, OAuth clients and secrets separate.
- [ ] Confirm DigitalOcean App Platform and Managed PostgreSQL availability in Frankfurt (FRA1), plan sizes, memory, CPU, network, storage, backup retention and current monthly quotes. Include email, domain, AI, monitoring, taxes and transfer costs. Record the approved budget and alerts. Recheck platform upload, timeout, build and connection limits.
- [ ] Choose the release packaging and review its versioned specification. The repository currently has a quality workflow and local PostgreSQL Compose file. A production Dockerfile, `.do/app.yaml`, deployment workflow and dedicated readiness endpoint have not been shipped. Review and test any required additions before use. Keep deployment manual and disable automatic releases from branch pushes.
- [ ] Keep one application instance and one Node process. MusicBrainz throttling, duplicate generation coordination and some rate limits are process-local. Review overlapping processes during rollouts. Require shared coordination and tests before horizontal scaling.
- [ ] Confirm the release scope. No Spotify API, embeddings, permanent cover storage, offline recognition, push notifications or unapproved analytics.

## 2. Rights, privacy and account lifecycle

- [ ] Confirm the intended public or commercial use with MetaBrainz, including registration, terms and any contract. Review [metadata licensing](METADATA.md) and the [public API rate policy](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting). Keep the one-request-per-second outbound limit across the entire deployment. Approve an identifying contact and freshness interval. Keep third-party artwork disabled until rights are cleared.
- [ ] Review the [AGPL license](../LICENSE), dependency licenses, third-party notices and the deployed version’s corresponding source access with the release owner. Verify that users can find the correct source and build instructions. Review rights for benchmark covers and icon assets.
- [ ] Review the [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data/) and [Gemini terms](https://ai.google.dev/gemini-api/terms) for the actual account tiers, regions and billing modes. Document retention, data use, subprocessors, transfer arrangements and permitted account-specific caching. Confirm applicable agreements with hosting, identity and email providers. FRA1 hosting alone does not establish where providers process requests.
- [ ] Publish reviewed privacy, terms, support and AI billing information. Explain temporary cover processing, provider-side handling, manual search, external listening links, automatic album interpretation and BYOK charges. Review consent requirements before any analytics or beta research.
- [ ] Approve retention and erasure rules for abandoned attempts, scans, bookmarks, private insights, credentials, usage, logs and backups. Implement and test required export, account deletion, cleanup and restore-after-erasure procedures before launch. The usage foreign key currently blocks deleting users with ledger rows. Removing history preserves usage and cached insights. Do not promise full erasure on scan deletion.
- [ ] Prepare incident response for credential disclosure, unauthorized access, provider abuse, data loss and unexpected charges. Specify notification responsibilities and escalation contacts.

## 3. Benchmark and set limits

Live tests require separate authorization, a consented test set, non-production accounts, approved maximum spend and an operator who can stop the run. Use the same labeled covers for both providers. Include vinyl and CD, glare, crops, ambiguous designs, multilingual titles, obscure releases, negative examples and repeated albums. Keep reference photos outside the app and repository. Use opaque case IDs.

1. Record the release, provider, exact model, prompt version, request settings, input dimensions, scenario, expected MusicBrainz release group and expected unknowns. Separate tuning from held-out cases.
2. Run recognition, catalog verification and optional enrichment separately. Distinguish automatic success, incorrect automatic matches, confirmation, manual recovery, timeouts, refusals and unknowns. Record attempts, failures, retries, latency and available usage for each operation. Separate cold and warm caches. Initial recognition can still be billable on a repeated scan.
3. Compute top-match accuracy, false automatic matches, recovery rate and end-to-end p50/p95. Include failure counts and sample sizes. Have reviewers check unsupported claims and relevance of up to three related albums per target, including sparse and empty cases. The [provisional similarity cutoff](AI.md#similarity) has synthetic evidence only.
4. Use dated [OpenAI](https://developers.openai.com/api/docs/pricing/) and [Gemini](https://ai.google.dev/gemini-api/docs/pricing) prices for the approved models. Include image and text inputs, output and any other billable units. Reconcile estimates against provider invoices. Report cost per attempt and per verified scan, including retries, failures and enrichment. Keep missing costs unknown. The adapters currently leave estimated cost unset.
5. Approve model IDs, provider timeout and maximum input/output bounds. Check model support for image input and structured responses. The adapters cap generated output at 2,048 tokens. Calculate the worst permitted cost of a **single request** across all enabled models and operations, rounded up to whole micro-USD. Do not enable hosted billing without a defensible upper bound.
6. Approve a distinct-scan allowance per user per UTC day, global daily spend ceiling and provider-side safeguards. Rehearse parallel reservations, exhausted quota, day rollover, failed or unknown outcomes, repeated requests and scan deletion. Each hosted call reserves against the global ceiling. Unknown cost retains the full reservation. Never fall back from a personal key to hosted billing.
7. Test memory and latency under concurrent uploads, slow connections, oversized and invalid images. Approve all four production scan settings after measuring Sharp decode and re-encode memory. Allow 16 KiB multipart overhead above the file limit where appropriate. Ensure app deadlines leave room for proxy and platform timeouts. Development defaults are not production approvals.

| Benchmark record | Fill in for each provider, model and cache state |
| --- | --- |
| Evidence | Date, commit, test set revision, sample size, prompt versions, reviewer |
| Quality | Correct / attempted, unknowns, false positives, manual corrections, enrichment issues |
| Performance | p50 and p95 in seconds, timeout count, memory peak, throughput |
| Cost | Pricing date, billable units, estimated and billed USD, unknown charges, worst case |
| Decision | Approved model and limits or rejection reason, owner and date |

## 4. Environment and secret inventory

Start with [.env.example](../.env.example). See [key setup](SETUP.md#keys-and-sign-in) for formats. Use encrypted server-side settings and restrict access by component and environment. Keep real values out of Git, build output, command history and tickets. Never copy a developer’s `.env.local` or run the local secret generator against production.

| Settings | Release check |
| --- | --- |
| `NODE_ENV`, `NEXT_PUBLIC_APP_URL` | Run the production Next.js build. If the optional public URL is supplied, use only the public HTTPS origin. Check client-visible values at build time. |
| `DATABASE_URL`, `POSTGRES_PASSWORD` | Use a managed connection with verified TLS and the intended database role. Supply separate migration credentials to the job through its own `DATABASE_URL`. The Compose password is local only. |
| `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET` | Exact public HTTPS origin without trailing slash and stable high-entropy secret. Review rotation and session invalidation. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Configure together. Register the exact origin and `/api/auth/callback/google` URL. Complete consent and publishing review. |
| `LOCAL_SKIP_EMAIL_VERIFICATION` | Leave unset. Production ignores the local opt-in. Confirm that unverified password accounts cannot access protected pages or APIs. |
| `RESEND_API_KEY`, `RESEND_FROM` | Configure together. Verify sender domain and DNS, restrict sending permissions and test verification, reset and delivery failures. |
| `AI_CREDENTIALS_ENCRYPTION_KEY` | Independent random 32-byte key encoded as 64 hex characters. Back up securely and test recovery using a test credential. Version-aware rotation is pending. Replacing the sole key breaks existing credentials. |
| `OPENAI_MODEL`, `GEMINI_MODEL`, `AI_REQUEST_TIMEOUT_MS` | Approved bare model IDs for enabled providers and a bounded positive timeout in milliseconds. |
| `OPENAI_API_KEY`, `GEMINI_API_KEY` | Server-owned keys only for approved hosted providers. Personal keys enter through Settings. |
| `HOSTED_AI_ENABLED` | Keep `false` until model, pricing and budget gates pass. Verify the disable procedure. |
| `HOSTED_SCAN_LIMIT_PER_DAY`, `HOSTED_DAILY_BUDGET_MICRO_USD`, `HOSTED_REQUEST_MAX_MICRO_USD` | Positive integers when enabled. The last two use millionths of a dollar. The request bound cannot exceed the daily ceiling. |
| `MUSICBRAINZ_USER_AGENT`, `MUSICBRAINZ_CACHE_TTL_SECONDS` | Real product, version and monitored contact. Approve a positive TTL or leave reuse disabled. |
| `SCAN_MAX_BYTES`, `SCAN_MAX_PIXELS`, `SCAN_MAX_EDGE`, `SCAN_TIMEOUT_MS` | Explicit approved positive integers. Missing or invalid settings disable production scanning. |

- [ ] Verify at least one sign-in method and the intended provider and billing paths. Confirm disabled options fail safely. Exercise live OAuth callbacks, account verification, password recovery, expired sessions and logout over HTTPS.
- [ ] Check the trusted proxy boundary and secure cookies. Validate exact Origin handling, CSRF defenses, redirects, authorization and cross-account isolation. Review shared in-memory sign-in limits before exposing the service. Never trust arbitrary forwarded headers.
- [ ] Disable request-body and sensitive URL logging, persistent upload buffering and caching of authenticated pages or APIs at every proxy, CDN and monitoring layer. Check that logs exclude images, credentials, cookies, tokens, auth links and raw provider payloads. Test with synthetic markers.

## 5. Build, data and recovery rehearsal

Run these checks on a clean checkout with the pinned Node and pnpm versions. The following commands are **local or CI only**. Use an isolated Compose database and verify the target first.

```sh
pnpm install --frozen-lockfile
pnpm peers check
pnpm exec drizzle-kit check
pnpm lint
pnpm typecheck
pnpm test
docker compose --env-file .env.local up -d --wait db
pnpm test:integration
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

- [ ] Review dependency and secret scans, release diff and generated SQL. Require the exact commit’s remote CI results, including any skips. Confirm fresh install, upgrade, repeated migration and rollback compatibility on a disposable copy. The test scripts create and drop local test databases. Never use them on a hosted database.
- [ ] After approval, create separate staging and production infrastructure. Review [database integration](https://docs.digitalocean.com/products/app-platform/how-to/manage-databases/), region, supported PostgreSQL version, trusted sources, verified CA handling and connection budgets. Separate runtime and migration privileges. Test both network paths.
- [ ] Verify managed backups and recovery windows. [Restore to an isolated cluster](https://docs.digitalocean.com/products/databases/postgresql/how-to/restore-from-backups/), reconcile schema and counts, test credential decryption securely, and record actual recovery time and data loss. Protect encryption secrets separately from database backups.
- [ ] Build with the frozen lockfile and `pnpm build`, keeping runtime secrets out of the build. Verify the selected Linux image can load Sharp. Review the [migration workflow](DATABASE.md) and run `pnpm db:migrate` once as a controlled [pre-deployment job](https://docs.digitalocean.com/products/app-platform/how-to/manage-jobs/) with the correct target. Stop on failure. Never reset data or use schema push.
- [ ] Start the reviewed artifact with `pnpm start` bound to the platform port and interface. Configure [health checks](https://docs.digitalocean.com/products/app-platform/how-to/manage-health-checks/) and a separate authenticated database smoke test. Verify DNS, TLS renewal, HTTPS redirects, headers, error handling and no accidental public database access.
- [ ] Monitor health, p50/p95 latency, 4xx/5xx, login failures, scan failures by safe code, provider timeouts, MusicBrainz throttling, budget reservations, actual charges, memory, database saturation, backup failures and email delivery. Assign alert recipients and test alerts without capturing private data.

## 6. Devices and private beta

- [ ] On real iOS Safari and Android Chrome, record device, OS, browser, release and result for each case. Test installation over HTTPS, home-screen icon cropping, standalone launch to Discover, sign-in redirects, safe areas, orientation, keyboard navigation, large text and screen readers.
- [ ] Test camera permission grant, denial and cancellation, gallery fallback, supported formats, orientation, large images, poor networks, retries, ambiguous matches and manual search. Verify photos disappear on completion, discard and exit. Exercise both billing modes only where authorized.
- [ ] Exercise the complete journey including listening searches, insights, repeat scans, bookmark-only access, deletion, related albums, two-device refresh, account switching and session revocation. Check that saved data never crosses accounts.
- [ ] After one online visit, launch offline and verify only the public fallback appears on a new navigation. Check reconnect, offline requests, logout and browser Back. Inspect Cache Storage for only `/offline.html` in the app’s cache. Test browser storage denial and an upgrade from the previous worker with open tabs. Confirm the new worker activates after closing old clients and unrelated caches survive.
- [ ] Obtain consent and explicit approval for a limited private beta. Finalize participant access controls, spend caps, incident contact, stop criteria and feedback method. Record denominators, observation windows, exclusions and failures. Do not add analytics without approval.

| PRD hypothesis | Measured result |
| --- | --- |
| Correct identification at least 90% | Pending |
| Median scan under 5 s and p95 under 15 s, warm and cold separately | Pending |
| Related suggestions relevant in human review at least 80% | Pending |
| Scans bookmarked 25%, listening-link engagement 30%, seven-day return 30% | Pending |

Review [product targets](PRD.md#beta-targets-hypotheses-not-benchmarks) with the release owner. Agree on acceptance criteria and document any exceptions. Synthetic similarity labels and mocked provider responses cannot establish these outcomes.

## 7. Release and rollback

- [ ] Record all sign-offs, outstanding risks, the exact artifact and migration versions, last known good artifact, rollback compatibility, backup timestamp, change window and on-call contact. Obtain an explicit go/no-go decision before any deployment.
- [ ] After approval, verify backup and target, run the reviewed migration job, release the tested artifact and check health, sign-in, scan, account isolation, cache behavior and spending. Use authorized test identities. Monitor through the agreed observation window.
- [ ] On unexpected charges, disable hosted billing, restart affected instances and verify new reservations stop. Account for requests already dispatched. On suspected data exposure restrict traffic, revoke affected access, preserve sanitized evidence and invoke the incident plan.
- [ ] On failed smoke checks or breached release limits, stop rollout and restore the previous compatible artifact and configuration. If schema changes prevent rollback, stop writes and use the rehearsed recovery plan with approval. Reconcile writes before cutting over a restored cluster. Never discard newer records silently.
- [ ] Keep `/sw.js` reachable on rollback. Ship a corrected worker at the same path with a fresh cache version if needed. Verify previously installed clients update, old shell caches are removed and online sign-in still works. Record the outcome and lessons learned.
