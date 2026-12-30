# Album sound carousel

**Proposed for after the MVP.** Embedded playback is outside the [current scope](../../AGENTS.md). Keep [Find a stream](../../src/server/metadata/links.ts) unchanged until the product owner approves playback and a provider permits the intended use. Evaluate Apple’s iTunes Search API first. Live playback and preview URL retention each need approval.

**Goal** — Let a listener sample up to five different tracks on a private album page, each for up to 20 seconds, then open the full album on the provider. A listener in a record shop should be able to skip straight to another track without waiting for the current sample to end.

## 1. Establish what we can offer

Start with a mock carousel and a review of one provider’s terms. Show the reviewer the actual proposed layout, including the other streaming links and any shop promotion. Decide which experience is authorized before integrating live content.

| Option | What the listener gets | Decision |
| --- | --- | --- |
| Licensed previews | Five track choices with deeg controls and a 20-second cap | Preferred if the provider explicitly allows this presentation, playback control and delivery method. |
| Official album embed | One provider-controlled player, loaded on request | Consider separately if the provider permits this context and product accepts its track list, playback length and sign-in behavior. |
| Existing search links | Spotify, YouTube and Bandcamp searches | Default for unresolved rights, uncertain matches, unsupported markets or playback failures. |

Twenty seconds is a design limit. The [US Copyright Office](https://copyright.gov/engage/musicians/) identifies no universal minimum duration that clears a use and distinguishes recordings from underlying compositions. Have a music licensing reviewer confirm coverage for both in each launch territory. A publicly accessible preview URL alone does not establish permission.

- [ ] Record the provider, agreement or terms version, review date, reviewer, eligible territories, permitted business model, expiry and takedown contact. Confirm how the provider enforces territory restrictions. Leave unsupported or unknown eligibility off.
- [ ] Check custom controls, early stopping, track selection, repeated playback, direct streaming, attribution, purchase links, metadata retention and placement alongside competing services. Recheck before monetization or a material layout change.
- [ ] Review third-party requests, cookies, consent, referrer handling and privacy disclosures. Verify that a self-hosted installation can keep playback disabled without credentials.
- [ ] Choose one approved mode for the pilot. If neither qualifies, stop at search links. Never switch providers silently on failure.

**Apple pilot.** Public iTunes Search API search and lookup requests require no API key. The separate [Apple Music API](https://developer.apple.com/documentation/applemusicapi/generating-developer-tokens) requires a developer token and is outside this pilot. The [iTunes Search API terms](https://performance-partners.apple.com/search-api) limit previews to promotion, require a nearby approved purchase badge linked to the store and “provided courtesy of iTunes” attribution, and prohibit saving or caching previews. Resolve whether private discovery alongside other services qualifies before considering that API.

**Alternative.** [Spotify Embeds](https://developer.spotify.com/business/documentation/embeds) document an album player. Review the applicable agreement and [developer policy](https://developer.spotify.com/personal/documentation/policy) separately for deeg’s use. Do not infer custom clip rights from embed availability.

## 2. Prototype the listening flow

Use a fake provider and a simulated playback clock. Test with five, two and zero available tracks. Keep the prototype independent of live music, provider accounts and scan billing.

1. In the [album page](../../src/app/(dashboard)/(private)/albums/[id]/page.tsx), place **Load previews from [provider]** immediately above **Find a stream**. Explain that loading contacts the provider. Preserve all search links in every state. Opening, scrolling or prefetching an album makes no preview requests.
2. On activation, show a loading state, then a horizontally scrollable list of numbered track buttons with titles. Keep the active track visible. Provide previous and next buttons, keyboard access, visible focus, screen-reader labels and a position such as “2 of 5”. Swiping only scrolls.
3. An explicit play action starts one track. Display play/pause, elapsed time, the actual allowed duration, provider attribution and a direct album link. Selecting a different track stops the old one immediately. Never autoplay the next track, loop, crossfade or preload the remaining audio.
4. For custom playback, prefer provider-supplied clips already bounded to 20 seconds or less. Where early stopping is approved, stop at the earlier of the source end and 20 seconds from the approved start. Pause and resume preserve elapsed time. Ended tracks require an explicit replay. If an exact contractual boundary is required, use provider-enforced limits because browser timers can run late.
5. On navigation, sign-out, tab hiding or unmount, stop playback, detach the source and cancel pending work. Ignore late responses from earlier selections. If a clip fails, leave other tracks selectable. For no match show “No previews available for this album.” For temporary failures offer a manual retry.

For the embed option, label the action **Load [provider] player** and render the unmodified official player after activation. Omit the custom controls and duration promise. Verify the provider supports the required privacy and playback lifecycle before enabling this mode.

## 3. Implement a small, reversible pilot

- [ ] **Configuration.** Add a server-only `ALBUM_PREVIEWS_ENABLED` flag, default false. Gate both page rendering and route access. Start with one reviewed market and a short, manually verified mapping of MusicBrainz release-group IDs to approved provider album IDs in server configuration. Skip unmapped albums. Use the shared PostgreSQL cache below for approved Apple metadata. The mock prototype needs no migration.
- [ ] **Authorization.** Add `POST /api/albums/[id]/previews` following the [credits route](../../src/app/api/albums/[id]/credits/route.ts). Validate the UUID and empty body with Zod, reject query parameters, require the session and enforce the same album visibility as `albumService.read`. Return the same missing response for unknown and inaccessible albums. Never accept a client-supplied user, provider URL, market override or catalog ID. Check access before contacting the provider.
- [ ] **Resolution.** Put provider calls and response validation in a server adapter. Keep selection in `src/server/services/album-previews.ts`. A [release group](../METADATA.md) can span editions. Verify artist, title and edition against the reviewed mapping. Reject ambiguous live, remastered, deluxe or compilation matches. Do not use search rank or AI guesses. Take the first five eligible distinct recordings in disc and track order, skipping unavailable tracks and duplicates. Return fewer when necessary.
- [ ] **Response.** Return a discriminated result for `clips`, `embed` or `unavailable`. Clips carry a stable track ID, title, allowed duration and approved browser playback reference. Embeds carry a validated provider ID. Include required attribution and canonical destination. Build links from allowlisted HTTPS origins and validated IDs. Reject arbitrary HTML. Use private, no-store responses. Keep credentials server-side.
- [ ] **Delivery.** Add `src/features/discovery/album-previews.tsx` with one player instance. Stream directly from the approved provider. Never proxy, download, trim, persist or cache audio in deeg or its service worker. Restrict media or frame origins to those required. Send no account IDs, scan history, photos, shop data or AI insights. Disable referrer disclosure where supported and verify actual network traffic.
- [ ] **Failure handling.** Apply per-account request limits, a bounded provider timeout and provider cooldowns on rate limits. Distinguish temporary errors from missing catalog entries. Keep failures isolated from album rendering, insights, library actions and metadata verification. Log only aggregate outcome counts and latency. Exclude playback URLs, tokens and listening history.

## 4. Share Apple catalog lookups across accounts

[Apple’s Search API documentation](https://performance-partners.apple.com/search-api) recommends caching search and lookup requests for large sites and prohibits caching preview audio. Confirm which response fields may be retained, for how long and whether preview URLs may be reused across accounts. Keep URL persistence off until explicitly cleared. If only IDs and descriptive metadata are permitted, reuse the verified album ID and fetch fresh playback references on demand. A metadata hit alone cannot eliminate that call.

### Data and expiry

Add a reviewed Drizzle migration for `apple_album_previews` and a repository under `src/server/repositories`. Use a unique key on **MusicBrainz release-group ID and Apple storefront country code**. Keep the approved Apple collection ID, lookup outcome, last successful lookup time, expiry and retry deadline. Store only permitted track fields in a Zod-validated list of up to five entries. Include track ID, title, disc and track position, store destination and, only if approved, a temporary public `previewUrl` with its own expiry. Exclude user identifiers, listening events, personalized URLs, credentials, raw responses and audio. No Redis or additional service is needed.

| Result | Proposed policy |
| --- | --- |
| Verified album and track IDs | Reuse while the reviewed mapping and retention permission remain valid. |
| Successful lookup | Refresh metadata after 7 days. Cap any approved URL lifetime at the earliest of metadata expiry, provider expiry and permitted retention. |
| Verified album with no eligible previews | Cache the empty result for 24 hours for that storefront only. |
| Timeout, malformed response or upstream failure | Back off for 5 minutes. Preserve the last successful lookup time and never turn a failure into an empty result. |
| Expired or broken reference | Discard it. Allow one on-demand refresh per failed version, subject to cooldown and quota. Require a new play action. |

These durations are proposed defaults. Shorten them to meet Apple’s terms. Reads never extend expiry. Purge expired fields on a maintenance schedule within the approved retention window, even for albums never requested again. If timely deletion cannot be guaranteed, omit those fields.

### Request flow and rate limits

1. After **Load previews**, authorize the album and check territory, feature flag, approved mapping and takedowns before reading shared data. Derive the storefront on the server and specify it in every Apple request. Never fall back to another country. Reject cached results if the approved collection ID changed.
2. Serve fresh usable entries immediately. On a miss, coalesce concurrent lookups for the same key into one in-flight request after each caller passes authorization. Recheck the cache before dispatch. Look up songs by verified collection ID through the Apple adapter, validate the response and upsert the allowed fields. Keep network calls outside database transactions. A later automated matching phase can search by verified artist and title when no mapping exists.
3. Apple documents approximately 20 calls per minute, subject to change. Start with a configurable **15 calls per rolling minute across the deployment**, counting all searches, lookups and refreshes across accounts and storefronts. Keep per-account abuse limits separate. Use the [current single Node process](../ARCHITECTURE.md) for coordination. Move quota and in-flight coordination to PostgreSQL before adding replicas.
4. On Apple HTTP 429, pause all Apple catalog requests for at least the failure backoff and honor longer `Retry-After` values. If the local budget is exhausted or the wait exceeds the request deadline, return temporary unavailability with the existing search links. Do not retry in the background, serve expired URLs or let clients trigger unlimited refreshes.
5. The browser streams directly from Apple when the listener presses play. Keep deeg’s API responses private and uncached. A browser playback error alone cannot establish that a URL expired. Offer manual retry for network errors and never accept a replacement URL from the client.

## 5. Verify and release

| Check | Acceptance criteria |
| --- | --- |
| Vitest | Fixtures cover alternate editions, duplicate recordings, multidisc order, missing clips, invalid URLs, expired references, short tracks and the five-track maximum. Fake timers verify pause, resume, replay, cutoff and rapid switching. |
| Integration | Disabled, signed-out, malformed and cross-account requests make zero provider calls. Test scan-only and library-only access, removed access, regional denial, timeouts, rate limits and no-store headers. |
| Cache and quota | With fake time and a stub Apple adapter, verify concurrent authorized accounts share one lookup, distinct storefronts stay isolated and unauthorized requests cannot read warm entries. Test all expiry windows, URL storage disabled, purge, mapping changes, one broken-link refresh, the 16th call in a minute and global 429 cooldown. |
| Playwright | Stub the provider. Verify no contact before opt-in, keyboard and touch navigation, accessible status, one active player, cleanup, blocked playback, retries and working search links throughout. |
| Approved pilot | Check real iOS Safari and Android Chrome on slow connections, with provider sign-in absent and third-party cookies blocked. Verify displayed attribution, direct destinations, edition accuracy and network privacy. |

Run `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration` and relevant `pnpm test:e2e` scenarios for the implementation. Keep automated tests independent of live catalogs.

Measure aggregate cache hits, upstream calls per preview request and rate-limit responses without tracking listeners. Before expanding, review every pilot match and report albums with zero, one to four and five eligible tracks, time to first playback and failure counts. Require zero known wrong-album matches or unauthorized requests. Resolve any rights or privacy issue before expansion. Decide whether coverage justifies automated catalog matching as a separate phase.

**Rollback** — Remove a disputed mapping or disable the flag globally and redeploy. Purge affected cache rows across storefronts and prevent pending requests from repopulating them. Verify new requests cannot resolve playback and the search links still work. Follow the provider’s revocation and takedown process for already issued references. Update the product brief, API, setup and privacy documentation only when behavior ships.
