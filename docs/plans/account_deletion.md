# Account deletion

**Proposed.** Give listeners a permanent way to delete their own account from Profile. Keep the shared AI spending cap intact and prevent a restore from bringing deleted accounts back. No implementation or retention policy has been approved.

## What blocks deletion today

- [AI usage](../../src/db/schema/app.ts) requires a user and also references the scan and its owner. Deleting a scan [detaches the scan ID](../../src/server/repositories/discovery.ts) but leaves the user reference. Even a personal API key validation can leave a row that blocks deleting the user.
- The [AI repository](../../src/server/repositories/ai.ts) uses those same rows for personal limits and the shared UTC-day budget. Simply cascading usage deletion would let the service spend money twice. Nulling the user alone would leave detailed request histories and break ownership assumptions.
- [Better Auth configuration](../../src/server/create-auth.ts) leaves deletion disabled. The [route allowlist](../../src/app/api/auth/[...all]/route.ts) also excludes it. In the pinned 1.7.30 adapter, transaction support defaults to off. A failed user delete could otherwise leave a listener without sessions or sign-in accounts.
- The [release checklist](../PROD.md) still needs decisions on retention, private support, export and restores. Local covers on an offline device cannot be erased remotely.

## Recommended experience

1. Place **Delete account** below the other Profile actions, separate from Sign out. Show what disappears, what remains, how to get a copy first and that deletion cannot be undone. Until export is available, offer a tested private request route. Never direct people to public issues for account requests.
2. Require a signed-in, verified account. Send a short-lived, single-use confirmation link to its verified email for both Google and password users. If email delivery is unavailable, disable self-service deletion and offer private support. Never silently downgrade verification.
3. Opening the link shows a confirmation screen. Require the same account and an explicit **Permanently delete my account** action. A mail preview, GET, prefetch or cancelled dialog must never delete anything. If the link expires, allow a new request.
4. After commit, revoke access on every device, clear local private state and show a signed-out confirmation. Signing up with the same address later creates a new, empty account. No grace period or retained identity for tracking repeat signups is proposed. Review quota abuse separately if it becomes a problem.

## Implementation order

### 1. Preserve the shared budget and erase private records atomically

- Add a small PostgreSQL table keyed only by UTC day with a total hosted cost in the existing exact numeric units. Keep no account, scan, provider, request or quota identifiers in it. Only today's total is needed. Prune expired totals during routine maintenance or the next reservation. Treat small totals as potentially sensitive.
- Use a reviewed Drizzle migration with a PostgreSQL BEFORE DELETE trigger on the auth user. In the same transaction, remove that user's usage rows, sum today's hosted costs from the rows actually removed using DELETE RETURNING, and add that amount to the daily total. Personal-key calls contribute zero. Preserve the existing foreign keys as a safeguard. No historical conversion is needed.
- Match the [budget calculation](../../src/server/repositories/ai.ts) exactly, including estimated cost, reserved cost and the conservative fallback for missing amounts. Resolve any legacy missing costs before enabling deletion or store a daily flag that closes spending until reset. Never release an unsettled reservation early.
- Update **both** allowance display and reservation enforcement to read live spend plus the daily total in one consistent snapshot. Keep per-account quota and rate calculations on live rows. Preserve the reservation lock. Coordinate deletion and reservations with a consistent lock order and test under contention. Deploy the budget reader before enabling any deletion path.
- Prevent new work for a disappearing account. Account for queued scans, key validation and in-flight insights. An already dispatched request may finish externally. Late results must neither recreate data nor debit the total twice. Retain the full reservation for that day if settlement loses the race.
- Verify cascades for sessions, linked accounts, scans, library, settings, encrypted keys, private insights, edits and derived tags. Visits are computed from scans. Preserve shared albums, credits, vocabulary, shops and other accounts. Inspect verification records separately because they have no user foreign key. Invalidate outstanding account-specific reset and deletion tokens and test stale verification links after re-registration.

### 2. Connect Better Auth and Profile

- Enable and test Drizzle adapter transactions covering Better Auth's session, linked account and user removal. Keep the budget transfer inside the database transaction. A separate beforeDelete hook that commits cleanup independently risks losing data if auth deletion fails.
- Use [Better Auth's deletion support](https://better-auth.com/docs/concepts/users-accounts) and existing mail delivery. Recheck the installed version before implementation. Use the supplied token in a dedicated confirmation page and submit it via POST. Keep the built-in destructive GET callback blocked. Keep tokens out of logs, referrers and analytics, remove them from the address bar and avoid third-party resources on that page.
- Expose only the necessary POST flow. Enforce exact origin, authenticated ownership, Zod validation, rate limits and a fixed destination. Never accept a target user ID. Test expiry, replay, wrong account, unavailable mail and token consumption followed by rollback. A failed transaction may require a new link but must leave the account usable.
- Reuse sign-out cleanup for query caches, unfinished and saved covers, active shop and list state. Notify other tabs. Clear stale state on session loss and next access on other devices without deleting another account's drafts. Explain offline limits and how to clear site data. Distinguish a lost response after commit from a confirmed rollback.

### 3. Prove recovery and release

- Decide backup and log lifetimes, support identity checks, provider handling and a working data-copy process. Document what deleting a stored key does and how to revoke it with the provider. Publish the private contact address.
- Keep a restricted erasure record outside the database restore point for the backup window only, using the minimum identifier needed for replay. Define how it survives failures and how it expires. Treat it as personal data. Rehearse restoring an isolated backup and reapplying erasures by original account ID before admitting traffic. Preserve later registrations and reconcile the current day's budget before resuming hosted calls.
- Run lint, typecheck, unit and disposable PostgreSQL integration tests, Turbopack build and desktop/mobile Playwright. Include two-account isolation, accounts with no usage, personal-key-only usage, detached scans, mixed costs, concurrent reservations, UTC rollover, duplicate submissions and injected rollback after auth cleanup. Verify old sessions fail, shared data survives, no extra hosted spend becomes available, and both sign-in methods work end to end.
- Test backup recovery and mail delivery in an approved isolated environment. Update the Privacy Policy, Terms, product guide and release checklist only after verification. If rollout fails, disable new deletion requests and confirmations while retaining the budget reader and completed erasures.

## Decisions before implementation

Approve immediate permanent deletion, email confirmation for both sign-in methods, and a fresh personal allowance on re-registration. Choose the private support address and retention windows before launch. Keep future paid subscription cancellation and invoice retention out of this phase.
