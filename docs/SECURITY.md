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

The dashboard layout and each page call a request-scoped server session check. Only a verified user reaches dashboard content. Personal record queries must apply the owner predicates in `src/server/repositories/ownership.ts` with a server-resolved user. This is application-level isolation. Database access alone does not enforce row-level visibility.

The Next.js auth handler restricts paths and requires the configured origin for POST. Better Auth handles request validation, sessions, CSRF, password hashing, verification, reset and Google OAuth. Production cookies are secure. Incoming development request logging is disabled and the site sends a no-referrer policy. Configure upstream access logs to omit sensitive auth paths, queries, bodies and headers.

Better Auth uses in-memory rate limiting on the single instance. No forwarded IP headers are trusted. Clients share per-path limits, including ten email sign-ins and five signup or reset requests per respective path per minute. Configure a verified proxy boundary and review rate limits before public use. Background email failures report a fixed error code. Delivery is best effort, with no persistent queue.
