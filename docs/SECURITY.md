# Security and privacy

## Account access

- Require verified email by default. Isolate [verification exceptions](deployment.md) from shared data. Require the exact application origin for writes and the signed-in email for verification requests.
- Apply owner filters in [repository queries](../src/server/repositories/ownership.ts). PostgreSQL does not enforce account isolation. A cursor or cached insight grants no access.
- Reading an album requires a completed photo scan, verified search or library entry. Insights require the same access, plus either validated catalog provenance or the matching provisional owner. Shared catalog searches exclude private rows. Before reserving usage, lock the owned History or Library record. Removing all History and Library entries for an album revokes access.

## Credentials and spending

- Validate a replacement key before overwriting the saved one. Use AES-256-GCM with a fresh 96-bit nonce and bind each key to its owner, provider and version.
- Keep the 32-byte encryption secret outside the database. Retain the old secret until all keys are re-encrypted and recovery is verified.
- Rate-limit sign-in, key validation, scans and searches. Reserve hosted quota and spending atomically before provider calls.

## Scan privacy

- Bound upload size and decoded pixels. Check file signatures, strip metadata and send only the re-encoded image to the selected provider. Send MusicBrainz only text and release IDs.
- Keep one pending draft plus at most 20 saved entries and 25 MB of queued JPEGs in IndexedDB. Scope access by signed-in account. Expire photos and review references 24 hours after selection, including across retries. Purge on expiry while Home is open and on next access. Release uploadable photos once image retries end. A pending metadata retry can still lead to an image retry, so retain the original within the same quota and expiry. Pending reviews can keep a local JPEG thumbnail up to 128 pixels on the longest side and 16 KiB within the same quota and expiry. Never submit the thumbnail for recognition. Warn before signing out with saved entries, clear local storage and notify other Home tabs. Browser storage may be evicted.
- Recheck account, provider and billing before saved uploads. The account header can only reject a session mismatch. Never use it to authorize access. Only explicit user action can start or resume processing. Capture time affects display and grouping only. Use server time for quotas, rate limits and authorization.
- Disable proxy disk buffering for uploads. Exclude request bodies, headers, query strings and provider payloads from logs.

## Browser safety

- Render external content as text and restrict outbound links and requests to approved HTTPS hosts.
- Clear private data on sign-out. Cache only the explicitly marked public `/offline.html` page. Never serve it for API calls, uploads or sign-in callbacks.

## Shop privacy

Only register public business contacts. The [operator workflow](guides/shops.md) requires human confirmation of destinations before display. Validate HTTPS URLs and platform hosts, keep research notes out of the database and use external links without referrers. The browser sends the public destination address to Google Maps when Directions is opened.

Opening Map loads the configured style and tiles in the browser. The provider receives the IP and viewed area. Requests use no referrer and contain no registry IDs, search terms or activity fields. No GPS permission is requested. Only verified coordinate pairs are selected for the directory. Location source, verification time and operator evidence stay out of responses. Map uses the same access rules as List.

The server restricts the test branch to one account on reads and assignments. With public Discover enabled, guests can read active branches and verified contacts through an explicit field list. The private test branch stays excluded. Only public facts enter the shared in-process cache. The authenticated shop API continues to require a session. See [ingress and rollout](SETUP.md#public-record-shops). Registration is an operator command with no browser write endpoint. Shop recency, counts, Want results and album associations use only the authenticated account’s completed scans, assigned manual discoveries and Library status. Keep shop identifiers out of provider requests. Clearing a scan association preserves the scan. Ending an active selection leaves earlier associations intact.

## Public albums

The catalogue and album pages require both [release switches](SETUP.md#public-albums). Only verified shared release groups are eligible. Public metadata and shared cache entries contain no account, scan or Library information. An uncached, owner-scoped check resolves the private destination separately. Opening the public URL never grants access to the private page. Public searches use local PostgreSQL data only. Private routes retain their own authorization checks.
