# Security and privacy

- Better Auth with Google OAuth and email/password; generated core tables. Use supported session/cookie/CSRF/origin protections; HTTPS, secure cookies in production, trusted origins explicitly configured. Resend handles verification/reset; avoid account enumeration and abuse.
- Authorize every request and scope reads/writes by session owner. Test cross-account access and ID guessing. Never trust a client user ID or provider choice without validation.
- BYOK encryption: AES-256-GCM using 32-byte server secret, unique random nonce per encryption, authenticated context binding user/provider/key version, store ciphertext/tag/nonce/version only. Keep encryption key outside DB in encrypted deployment secrets; plan rotation and backups. Never return plaintext or include it in logs/errors. Delete credentials on user request. Hosted keys server-only.
- Process photographs temporarily in memory; no persistent local file, object storage, DB blobs, analytics capture or service-worker cache. Validate actual format/size/dimensions, reject malformed or oversized inputs, strip EXIF via re-encoding where feasible, bound decompression and processing. Clear client reference on completion/exit. Provider-side retention is separate; disclose provider data handling and verify current terms before launch.
- Rate-limit sign-in, scan, search and credential validation; atomic quota reservation and global spend ceiling; no automatic hosted fallback. Apply request timeouts, safe retry policy and outbound host restrictions.
- Render model/external content as text, not trusted HTML; do not execute instructions from album images/metadata. Validate links and use safe external navigation. Do not fetch arbitrary user URLs.
- Avoid caching private API responses/authenticated pages in service worker; cache only public static shell/assets. Clear sensitive local state on logout.
- Minimize logs; request IDs, timing and safe error codes only. No raw photos, credentials, full provider payloads or session tokens. Define retention/deletion policy before beta. Support account deletion and privacy rights; validate handling of usage records.
- Confirm MusicBrainz and artwork licensing, provider terms and privacy disclosures. Open-source code license is separate from data and art. No external compliance claims until reviewed.

## Current authentication boundary

The dashboard layout and each page call a request-scoped server session check. Dashboard pages and private APIs require an authenticated session and a verified email by default. The [local testing option](SETUP.md#local-password-testing) relaxes the email check only in development with loopback auth and database hosts. The separate [private testing override](deployment.md) `REQUIRE_EMAIL_VERIFICATION=false` also allows unverified sessions on remote deployments. Neither option marks the address as verified. Keep this environment isolated from shared data and untrusted clients. Manual verification requests require a matching session email, configured sender and exact origin, with a limit of five per minute. Personal record queries must apply the owner predicates in `src/server/repositories/ownership.ts` with a server-resolved user. This is application-level isolation. Database access alone does not enforce row-level visibility.

The Next.js auth handler restricts paths and requires the configured origin for POST. Better Auth handles request validation, sessions, CSRF, password hashing, verification, reset and Google OAuth. Production cookies are secure. Incoming development request logging is disabled and the site sends a no-referrer policy. Configure upstream access logs to omit sensitive auth paths, queries, bodies and headers.

Better Auth uses in-memory rate limiting on the single instance. No forwarded IP headers are trusted. Clients share per-path limits, including ten email sign-ins and five signup or reset requests per respective path per minute. Configure a verified proxy boundary and review rate limits before public use. Background email failures report a fixed error code. Delivery is best effort, with no persistent queue.

## AI credentials

Credential writes require an authenticated session and exact application origin. The server validates the chosen provider and key before replacing the owner's encrypted row. Each write generates a fresh 96-bit nonce for AES-256-GCM. Authenticated data binds the user ID, provider and key version. The database holds Base64 ciphertext, nonce and 128-bit tag with version 1. Missing keys, altered rows and unsupported versions fail closed. Five validation attempts per owner are allowed in a rolling minute, including failures.

Keep the independent 32-byte encryption secret in encrypted server configuration. Before rotating, retain the old secret securely, implement version-aware decryption for both versions, re-encrypt each row with a new nonce and version, verify recovery, then retire the previous version according to backup policy. Automated rotation is pending. Replacing the sole configured secret today makes existing keys unusable.

## Scan privacy

The browser prepares an in-memory JPEG before submission, clears the file input and releases the compressed copy on completion, when only metadata is required, on discard or on exit. The server bounds multipart reads, checks file signatures and declared types, limits decoded pixels and re-encodes with Sharp using orientation correction and metadata stripping. Only the re-encoded image is eligible for the selected AI provider. MusicBrainz receives text queries and release-group IDs.

No photo, filename, EXIF data, raw provider payload or credential is stored with a scan. The server releases temporary buffers after processing. An application deadline cannot retract an external request already sent. Check provider retention and terms before any hosted launch. Upstream proxies must disable persistent request-body logging and disk buffering of uploads. Set corresponding request limits at the edge.

Abandoned scan retention remains undecided. The application stores candidate information for recovery and drops recognition hints and alternate matches on completion. No automatic deletion period has been introduced.

## Album access

Album reads require a completed scan or bookmark owned by the authenticated session. New insight generation requires a completed scan. The client cannot supply an owner, prompt, album metadata, model or billing override. Generation also requires the configured Origin. The service validates provenance and reconstructs links on fixed HTTPS hosts. Model content is rendered as text. Unowned legacy insights and other accounts’ results are excluded even for identical releases.

## Personal discovery

Every list query and mutation uses the authenticated session owner. Cursors only position a query within that owner’s records. Mutation routes check Origin. Opening or refocusing a list requests fresh private data without saving it to browser storage. Deleting a history event does not delete the shared album, account-specific insight cache or billing records. Removing both the last scan and bookmark revokes album access. Usage retention and account deletion policy remain open.

## Related discoveries

Target access, candidate history, bookmarks and insight versions use the authenticated session owner. A cached insight alone grants no album access. The server checks MusicBrainz provenance and validates cached interpretation data before comparing albums. The response includes only the displayed shared evidence and the account’s own activity dates. The UI renders explanations as text. No listening history, scan data or tags leave the application for similarity processing.

## Offline boundary

The worker installs only `/offline.html`, fetched without credentials and with redirects rejected. Installation requires HTTP 200, HTML content type and the explicit public shell header. Keep the document static, script-free, free of user data and independent of runtime assets. Preserve the shell marker only on this path. Never rewrite a login or error page to the shell URL.

Only same-origin GET navigations to known page routes can receive the fallback. APIs, uploads, mutations, OAuth callbacks, non-document requests and other origins bypass it. The shell links back to a fixed Discover path. Cache Storage never receives personalized documents, request URLs with tokens, photographs or account data. Check browser history, logout behavior and upstream HTTP caching independently during [release testing](PROD.md).
