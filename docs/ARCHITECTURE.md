# Architecture

## Runtime and scaling

[DigitalOcean App Platform](deployment.md) runs one Node.js process with managed PostgreSQL in Frankfurt (FRA1). MusicBrainz throttling and coordination of concurrent insight requests happen in that process. Before adding instances, coordinate both across processes and preserve the deployment-wide limit of one MusicBrainz request per second.

## Server boundaries

- Server components call [services](../src/server/services) directly. Browser requests reach the same services through [route handlers](../src/app/api).
- Services coordinate workflows. [Repositories](../src/server/repositories) own database access. External calls run outside database transactions. Keep database, cryptography and image processing code on the server.

## Scans and albums

- Scans run within a request deadline. PostgreSQL records each state transition so confirmation and metadata retries can resume without the photo. No background worker continues a timed-out request.
- A MusicBrainz release group identifies a shared album. A provisional album belongs to one account and has no release group until a verified match replaces it. Multiple scans can reference the same album.
- Only a visible album page requests missing insights. Server rendering and prefetching never trigger generation. Concurrent requests for the same interpretation share one provider call.
- The server computes [related discoveries](AI.md#similarity) across the account’s eligible library on each read. It stores neither scores nor recommendations.

## Shop directory map

The [map renderer](../src/features/shops/shop-map-layers.ts) loads [MapLibre GL JS](https://maplibre.org/maplibre-gl-js/docs/) only when opening a map with pinned results. The existing public directory and signed-in shop reads select verified coordinates. Filtered results become GeoJSON in the browser with a local index per branch. Clustering runs in the MapLibre worker. React resolves selected indices to branch details and owner activity. The street map uses [OpenFreeMap](https://openfreemap.org/quick_start/) by default. The application does no runtime geocoding.

## Dashboard and offline behavior

- PostgreSQL is the source of truth. [TanStack Query](../src/lib/queries.ts) keeps a separate in-memory cache per account. Active lists refresh on focus. Writes invalidate affected lists and related discoveries.
- The dashboard never retries failed writes automatically. The only offline writes for discovery are photos saved from an already loaded Home. IndexedDB v2 preserves the single pending slot and adds a bounded collection keyed by account and submission UUID. A transaction moves a draft, checks limits and commits before acknowledgment. A foreground Web Lock serializes processing across tabs. Versioned claims persist billing choice and recovery state before upload. Restore, focus and reconnect never start a submission. Keep photos and personal keys out of query keys, mutation variables and results.
- Completed scans use capture time when available, otherwise confirmation time. Digs group this timeline before filtering. Confirmation invalidates discovery, shop, dig and related queries.
- The [service worker](../public/sw.js) serves the public offline page only when navigation fails to reach the network. HTTP errors pass through. Keep the worker URL stable and bump the cache version when the offline page changes.
