# Public Discover · Shops, albums and city guides

**Status** — Phase 2 adds [guest browsing](../product/record_shops.md#browse-before-signing-in) behind a disabled-by-default [release switch](../SETUP.md#public-record-shops). Phase 3 adds [public albums](../product/album_details.md#public-albums) behind a [separate switch](../SETUP.md#public-albums). Phase 4 adds [automatic city guides](../SETUP.md#public-city-guides). Community contributions remain a proposal.

## Product direction

Help someone plan a record-shopping trip before they have a deeg account. A visitor can browse shops in a city, check a branch’s address and open directions. Eventually they could explore records discovered there, follow an album to other shops and start a private dig of their own.

The directory should be useful even if nobody shares a discovery. Publishing an album or a shop says nothing about who visited, scanned or saved it. A link between the two requires separate evidence and permission.

## Public shop profiles and visitor scenarios

Imagine a listener planning a Saturday in London. They open **Rough Trade East** from a shared link. The examples below illustrate a possible visit. The artists, genres and album sightings are fictional examples of community activity.

### What the visitor sees

| Profile section | Example | Earliest phase |
| --- | --- | --- |
| **Rough Trade East · London, United Kingdom** | Branch address, directions, website, Instagram, Discogs and Share. Show only verified links. | 2 |
| **Start digging** | Choose this branch for a private visit after signing in. | 2 |
| **Other shops in London** | Compare walking routes from the current branch across neighbourhoods, open another profile or browse the city guide. | 4 |
| **Discovered here** | Browse a grid of album covers with artist and title. Open *Kind of Blue* by Miles Davis. | 5 |
| **Most discovered artists** | Miles Davis, Aphex Twin, Radiohead and Brian Eno. | 5, optional |
| **Genres people discovered here** | Jazz, electronic, experimental and alternative. | 5, optional |

### What visitors can do

1. **Plan a record-shopping trip.** A visitor looking for jazz compares the London guide’s shop profiles, shares one with a friend and opens directions. If a branch has no publishable discoveries, its address, contacts and nearby shops remain useful.
2. **Follow a record to another shop.** From Rough Trade East, the visitor opens *Kind of Blue*. Under **Where people discovered this album**, they see Rough Trade East in London, Rush Hour in Amsterdam and Disk Union Shibuya in Tokyo. They follow Rush Hour to explore more records and open the Amsterdam guide. Both the grid and the album page explain that these are past finds and suggest contacting the shop to check availability.
3. **Start a private dig.** At the shop, the visitor taps **Start digging**, signs in, returns to the branch and confirms their choice. Their scans stay private. Sharing the shop link with a friend reveals neither their visit nor their Want list.

Treat artist and genre summaries as a separate Phase 5 experiment. Use only qualifying public album–shop pairs and approved catalogue metadata. Rank artists by distinct qualifying albums and explain that measure beside the list. Exclude personal tags and repeat scans. Hide summaries when coverage is too sparse or a privacy review finds that rankings could reveal individual contributions.

## Decisions for review

| Decision | Recommendation | Why |
| --- | --- | --- |
| First public release | Start with reviewed shop listings. Add albums and city guides independently. | A small directory can launch without disclosure of listener activity or new provider traffic. |
| Addresses | Keep the existing Discover URLs and add public albums under Discover. | Shared links stay stable and the private dashboard needs no migration. |
| Album ownership | Publish one catalogue page per eligible MusicBrainz release group. | Five hundred listeners scanning the same record still produce one public page. |
| Community contributions | Pilot explicit sharing of individual finds, off by default. | A listener can contribute one record without publishing a visit or library. |
| People and libraries | Keep them private throughout this plan. | Public identity, bulk sharing and moderation need a separate decision. |

### URLs and access

| Destination | Proposed address | What the visitor gets |
| --- | --- | --- |
| Directory | `/discover` | Public entry point with a shop list or links to categories |
| Shop list | `/discover/shops` | All public branches, including cities without a guide |
| Physical branch | `/discover/shops/[slug]` | One shareable URL with a separate private section for the signed-in listener’s activity |
| Public album | `/discover/albums/miles-davis-kind-of-blue-[release-group-uuid]` | The same published facts for guests, members and crawlers |
| Personal album | `/albums/[id]` | Existing authenticated view with access checks, library actions and personal insights |
| City guide | `/discover/cities/thessaloniki-gr` | Reviewed branches in one city |

Use an immutable, unique public key to resolve an album and a readable slug for sharing. Redirect old slugs to the canonical address only for published records. Preserve branch identity across renames. Share actions copy only public URLs and appear only when a public destination exists.

## Implementation phases

Each phase can stop at its exit check. Phases 3 and 4 can proceed independently after the directory launches. Phase 5 needs both the directory and public albums, plus a separate privacy decision.

### Phase 1 · Separate reads while everything stays private

The [read-only repository](../../src/server/repositories/public-discover.ts) uses existing eligibility rules. No production query, ID list or migration is required.

| Record | Eligible data | Omitted |
| --- | --- | --- |
| Active branch outside the private test branch | Slug, name, neighbourhood, address, city, country and verified contacts | Internal ID, unverified contacts and all listener activity |
| Shared album with matching MusicBrainz release-group provenance | Release-group ID, title, artist, first release date, MusicBrainz source, saved community genres and confirmed cover when enabled | Provisional albums, internal ID, scan photos, unverified artwork URLs, raw provider payloads and private data |
| Stored reference edition | Valid credits, instruments and tracks when display is enabled, with older results labelled | Missing, disputed or invalid snapshots, refresh controls and connection scores |

A scan verification deadline does not remove a previously verified album from the catalogue. New scans still follow the existing verification rules. Public eligibility never creates History or Library entries. The release group ID is the stable key for Phase 3.

#### Requirements

- Define an explicit list of publishable fields for branches and albums. Exclude test branches, personal records, provisional matches, private corrections and account-specific AI output. Keep publication eligibility separate from the presence of a database row.
- Reuse presentation components. Give public pages dedicated server reads that can only load approved stored data. Keep refresh, generation and editing in authorized private workflows. Apply this boundary to every new provider.
- Keep provider rollout switches independent of access. Even with fetching enabled globally, a public visit must never trigger enrichment, retries, queued work or billable usage. Never accept a client flag as permission to refresh.
- Review display rights, attribution, retention and expiry for each field. Omit missing or expired data when display is disallowed. When artwork is enabled, browsers may load a previously confirmed Cover Art Archive URL for that release group. Use a record icon for missing or failed images. Public servers never probe the archive.

**Exit check.** With provider calls instrumented, test fresh, stale and missing data with fetching enabled. Public server reads make zero provider calls or writes. Existing [album details](../product/album_details.md) and signed-in shop behaviour still work. No routes have opened.

#### Traffic protection before opening public routes

The [public read service](../../src/server/services/public-discover.ts) has a process-local limiter, a 128-entry cache with a 30-second lifetime, shared in-flight reads and a provisional limit of four concurrent database loads. Successful public results alone are cached. Call `invalidate()` on removal. The service reports hits, loads, throttling, active loads and unavailable responses.

**Before production rollout**, verify trusted client IP handling at ingress and review cache expiry after administrative changes. Check provider display rights before Phase 3. Validate render capacity and latency under real HTTP load. The local service only bounds reads. Multiple replicas need coordinated limits and invalidation.

- **Limit repeated requests early.** Prefer a trusted edge or reverse proxy before Next.js. Verify deployment support and protect any direct origin path. If enforcing in the app, check before rendering or querying PostgreSQL. Trust only a client address established by the configured ingress. Keep counters short-lived and bounded, and avoid logging raw IPs.
- **Pilot a shared budget per IP.** Start with a bucket of 10 requests that refills by one per second across public page and data reads. Count navigations, prefetches and unknown slugs, including requests that vary query strings. Exclude static assets from this budget. Return an uncached HTTP 429 with `Retry-After` when empty. These numbers are provisional. Check shared shop Wi-Fi and normal browsing before tightening them.
- **Reuse public responses.** Cache only explicitly public content, combine concurrent work for the same cache miss and ignore irrelevant query parameters in cache keys. Keep session-specific responses private. Purge on withdrawal or removal. Never serve a withdrawn result as stale content.
- **Protect capacity across IPs.** Set a maximum for concurrent uncached public renders based on load tests, reserving database capacity for signed-in work. Shed excess uncached work with a temporary 503 and `Retry-After`. Track cache hits, throttled requests, origin latency and database saturation.

**Launch check.** In a controlled test, send 10 page requests per second from one address for a minute. With a full bucket, roughly 70 of 600 requests should pass the limiter and fewer should need rendering for a repeated URL. Verify recovery after a pause, multiple visitors behind one IP, varied URLs and simultaneous cold requests from many addresses. Confirm private flows stay responsive and public traffic triggers zero enrichment.

### Phase 2 · Launch the shop directory and branch profiles

Use the [guest directory and branch profiles](../product/record_shops.md) for a controlled rollout. List only active, reviewed public branches. Preserve one URL per branch and keep personal discoveries private by default.

- Link **Discover** from the landing page. Render public branch details, titles, descriptions and canonical links in the initial HTML. Share only the canonical URL.
- Browsing or sharing never changes the active shop. **Start digging** requires sign-in. After authentication, return to a validated local branch URL and let the visitor confirm. If the branch closed, return to Discover without changing the active shop.
- Load each listener’s activity separately with owner checks. Keep it out of shared caches and clear it on sign-out or account changes. A failed private request leaves the public profile usable.

**Exit check.** Test the same link as a guest and two different members on mobile and desktop. Verify public browsing, safe sign-in returns and isolation of personal activity across sessions, HTML, APIs and link previews. Closed branches disappear publicly while private history remains available.

### Phase 3 · Pilot canonical album pages

All eligible verified albums can be public. Link them from Discover independently of private scan activity. Show artist, title, release year, source links, a factual overview, saved community genres and permitted saved credits with reference-edition attribution. Leave gaps when information is unavailable. Keep personal tags, related discoveries, scans and shop associations private.

Offer **Open in deeg** for an authorized listener. Everyone else can enter the normal sign-in or search flow. Visiting the page never adds a library item or grants private album access.

**Exit check.** Two accounts with the same album share one public URL. Albums with identical names and different release groups remain distinct. Test guest and member page loads, metadata, previews and browser requests with cold caches. Allow only expected browser cover requests. Verify zero server provider calls, no private fields and no published page for unapproved records.

### Phase 4 · Publish useful city guides

Publish a guide for every city and country pair with at least three active public branches. Group shops by neighbourhood and link to directions and branch profiles. Include other neighbourhoods in shop suggestions and offer walking routes between branches. Use the same public directory for suggestions and the sitemap. Keep all cities searchable in **Browse record shops** at `/discover/shops`. See [Plan a trip](../product/record_shops.md#plan-a-trip).

**Exit check.** A guest can plan a visit on mobile without signing in. Check similarly named cities and branch closures. Only eligible pages appear in navigation, canonical metadata and the sitemap.

### Phase 5 · Test “Discovered here” with consent

Before collecting contributions, review consent wording, retention, withdrawal timing and the minimum number of distinct contributors per album and branch. Use synthetic examples to check whether enough pairs would qualify. Leave the feature off if participation is too sparse.

- Preview exactly what sharing a find contributes. Require a deliberate opt-in for each eligible find. Never import past scans automatically. Keep contribution consent independent of any future profile visibility.
- Show a deduplicated **Discovered here** album grid on the shop and **Where people discovered this album** on the album. Label both as historical discoveries. Availability and retailer endorsement are unknown.
- Use the same approved aggregate in both directions. Count each contributor once per pair. Suppress small groups, omit names, exact dates, counts and visit groupings, and review whether changes between releases could identify someone.
- Allow withdrawal. Recalculate both pages after withdrawal, corrections, deleted scans or account deletion. Remove affected links and invalidate cached output when eligibility changes.

**Exit check.** Test repeated scans by one person, just below and at the approved threshold, withdrawal below it and reassignment to another branch. Verify both directions, cached pages and previews. Turning off community results must leave the directory and album catalogue usable.

## Rollout and review

Pilot each public page type behind an independent release switch. Use the eligibility rules above and enable indexing only after checking direct links, metadata and removal. For a privacy incident, disable the affected surface, purge cached responses and remove sitemap entries. Preserve private access and history.

Review aggregate visits from directory to branch, directions clicks, album exploration and completed **Start digging** actions after sign-in. Collect only approved, privacy-preserving measurements. Compare the pilot with the previous period and report sample sizes. Check whether visitors mistake discoveries for current stock. Any exposure of private activity or public-triggered enrichment blocks expansion.
