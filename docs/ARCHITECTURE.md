# Architecture — approved baseline

## Decisions

Web/PWA, Next.js App Router with TypeScript, pnpm, Tailwind CSS and shadcn/ui. One modular monolith on DigitalOcean App Platform, Managed PostgreSQL, Frankfurt FRA1. Drizzle ORM and Drizzle Kit; Better Auth generated core tables and Google/email-password; Resend; Zod; Vitest and Playwright. Official `openai` and `@google/genai` SDKs, hybrid BYOK/hosted credentials; MusicBrainz verification; deterministic structured similarity. Cloud account sync; temporary photos only; AGPL-3.0. No Redis, vector DB, separate backend or permanent object storage.

```mermaid
flowchart TD
  B[Browser PWA] --> N[Next.js server]
  N --> A[Better Auth]
  N --> S[Scan / album / bookmark services]
  S --> D[(PostgreSQL via Drizzle)]
  S --> M[MusicBrainz adapter]
  S --> P[AI provider adapters]
  P --> O[OpenAI]
  P --> G[Gemini]
  S --> R[Structured similarity]
  A --> E[Resend / Google OAuth]
  A --> D
```

## Layout

```text
src/app/(auth)/
src/app/(dashboard)/{discover,history,bookmarks,albums/[id],settings}/
src/app/api/{auth/[...all],scans,albums,bookmarks,providers,usage}/
src/components/ui/
src/features/{scanner,discovery,history,bookmarks,settings}/
src/server/{ai,metadata,services,repositories,similarity}/
src/db/schema/auth.ts
src/db/schema/                 # application table modules
src/lib/{auth,auth-client,encryption}.ts
drizzle/
public/
tests/
.do/app.yaml
.github/workflows/
```

Route handlers validate requests and authorize sessions; services orchestrate; repositories own DB access; providers own external requests. Server modules must not enter client bundles. Use Node runtime for DB/crypto/image requests. Share Zod contracts where useful.

## Scan execution

Initial proposal: bounded synchronous requests with persisted scan state, no background worker. POST scan creates attempt, identifies from compressed image, searches MusicBrainz; return candidates if uncertain; confirm endpoint continues without needing photo. Persist verified album and enrich separately. If an external timeout occurs, return recoverable state and permit retry. Do not claim background completion. Set explicit request timeout and upload limits based on App Platform constraints. Use idempotency and transactional state transitions. Browser retains image only in memory while needed. Cached insights may avoid enrichment but initial recognition generally costs AI.

## Metadata and cache

Canonical entity is MusicBrainz release group, not pressing. Query local cache first when identity is sufficiently specific; otherwise verify via MusicBrainz. Deduplicate by release-group MBID. Keep provenance and freshness. Respect standard one-request-per-second limit globally; initially single instance, serialize external calls and use cache; before scaling implement shared PostgreSQL coordination or approved alternative. Do not block transactions during external HTTP requests. Respect Retry-After and bounded retries. Review commercial/open-source eligibility, supplementary data licenses and artwork rights before launch. Direct streaming links only if known/verified; search URLs otherwise. No Spotify metadata sent to AI.

## Decisions not yet approved or validated

Exact dependency/model versions, hosted quota and budget, production relevance cutoff, upload limits, cache expiry, artwork source/rights, MusicBrainz access eligibility, domain and branding. Propose defaults and get approval where significant. Benchmark before public deployment.

## Album experience

The server-rendered album page and authenticated API use the same album service. A completed scan or bookmark grants its owner access to local verified facts and generated listening searches. Once visible, the client requests missing insights for a scanned album via POST. Server rendering, prefetch and bookmark-only access never start generation. Retries after provider failure require explicit action. Cached interpretations are account-specific. Concurrent equivalent requests share an in-flight promise within the approved single Node process. Introduce shared coordination before scaling to multiple processes. No database transaction spans provider I/O.

## Personal discovery

PostgreSQL is the source of truth for confirmed scans and saved albums. History and Bookmarks fetch private pages when opened, searched or refocused. Discover requests the latest three scans and refreshes after scan completion. The album page refreshes its bookmark state on focus. Synchronization uses authenticated reads without background polling, push infrastructure or persistent client copies.

## Related discoveries

The album service checks access and selects the current account’s active interpretation. A single candidate query groups completed scans by album, joins bookmarks and version-matched private insights and excludes the target. The server compares eligible albums across the full library and retains the three best matches. A single request can read all eligible records for the account. Large-library performance remains unmeasured.

The [similarity engine](AI.md#similarity) is deterministic and has no provider dependencies. No scores or suggestions are persisted. Changes to bookmarks, history and insight versions take effect on the next read.

## Progressive web app

The root layout exposes a [Next.js manifest](https://nextjs.org/docs/app/guides/progressive-web-apps), standalone launch at `/discover`, an SVG tab icon and PNG home-screen icons. The design uses the existing record motif and palette. Confirm final branding before launch. See [browser installation requirements](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_installable).

The production client registers a root-scoped [service worker](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API/Using_Service_Workers) on secure origins. Every allowed document navigation tries the network first. A failed connection can return the self-contained public fallback. Normal HTTP responses, including access denials and server errors, pass through. The worker never writes runtime responses to Cache Storage. Installation is optional and ordinary online use continues if registration fails.

When updating the shell, bump the version in `public/sw.js`. Leave the worker URL stable and revalidatable. The replacement waits for the previous worker’s clients to close before activating. Activation removes obsolete app shell caches and claims clients. No push or background synchronization is registered.

## Dashboard data fetching

[TanStack Query](https://tanstack.com/query/latest/docs/framework/react/overview) manages client-side API reads and writes within the authenticated dashboard. Each mounted account gets a separate in-memory query client. Shared HTTP handling in `src/lib/api.ts` validates responses with Zod, disables browser caching and restricts requests to the same origin. Better Auth handles authentication. Server components continue to call server services directly.

History, recent scans and bookmarks use cursor-based infinite queries keyed by collection, search and view. Successful changes invalidate the affected lists and related discoveries. Manual catalog searches and scan status checks remain user-triggered. Reads support cancellation and the active lists refresh on focus. Settings and album mutations refresh server-rendered data.

The client does not persist data, retry failed requests automatically or queue offline writes. Inactive entries have zero retention time and successful sign-out clears the client. Cover blobs and personal keys stay out of query keys, mutation variables and results. The browser keeps transient inputs only for submission and the existing explicit scan retry flow.
