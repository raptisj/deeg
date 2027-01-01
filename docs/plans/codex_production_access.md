# Production diagnostics from Codex Cloud

**Decision — Option 1 selected.** Add restricted, read-only operations to the existing deeg Next.js application. Start with recent runtime logs and deployment information, then add database reports. No implementation, production access or deployment has been approved by this plan.

**Goal** — From a private Cloud task, the operator can ask “Why did scans fail in the last hour?” or “What would the vocabulary update change?” while the Mac is off. Codex can investigate and report findings independently. Production changes stay with the operator.

## What the operator needs to provide

| When | One-time setup |
| --- | --- |
| Before enabling logs | Create a DigitalOcean token limited to `app:read`. Store it as a runtime-only secret on the existing web component. Confirm which apps it can see before accepting that exposure. |
| Before connecting Cloud | Generate a dedicated random operations credential. Configure the verifier in deeg and the credential as an HTTPS network secret in a private, owner-only `deeg-ops` Cloud environment. Restrict it to the exact production hostname. Enter secrets directly in the respective settings. |
| Before database reports | Review the required reads and grants. Use the existing operator workflow to provision a restricted reader and configure its connection on the web component. Verify access to Drizzle history separately. |
| At each rollout | Review the changes, approve deployment and activation separately, then check sanitized results against the existing operator tools. Pushes to main currently deploy automatically. |

**Expected incremental hosting cost** — $0 if the existing instance has enough spare capacity and current plans cover usage. No additional application, domain, database, VPN or always-on worker is planned. Measure load before enabling large reports. Historical log storage, larger instances and separate execution infrastructure would require a new cost decision.

Keep the [ordinary Cloud environment](../guides/codex-cloud.md) development-only. Its current prohibition on production commands remains in force. Document the narrow exception for the operations environment at rollout. Never copy Keychain credentials, database URLs, personal environment files or DigitalOcean tokens into Cloud.

## How requests work

1. A small proposed `pnpm ops` client and Codex skill translate a request into a named operation with bounded arguments. The skill explains how to interpret incomplete results.
2. The [Codex Cloud HTTPS proxy](https://learn.chatgpt.com/docs/environments/cloud-environments) substitutes the network secret for the configured destination. Verify availability and substitution on port 443 before rollout.
3. Next.js route handlers under `/api/ops/` verify the dedicated credential and operation permissions on every request. These are internet-facing endpoints. Normal user sessions confer no operator access. Existing session and ownership checks remain unchanged.
4. Server services call the DigitalOcean adapter or fixed repository queries. Only validated, sanitized results return to Cloud. No shell invocation, arbitrary SQL, caller-supplied URLs, scripts or checkout execution.
5. Record a sanitized audit event with time, credential identifier, operation, request ID, result and duration. A shared environment credential identifies the environment only. Exclude credentials, headers, raw parameters and report bodies.

**Main trade-off** — The web process gains a DigitalOcean read token and shares capacity with diagnostics. A separate reader limits accidental writes through report queries, but a compromised web process still has its ordinary application permissions. Keep the migration credential out of the web process. Revisit isolation if that exposure becomes unacceptable.

Network secrets limit credential disclosure. Code running in the operations environment can still exercise its permissions. Use trusted checkouts, restrict outbound destinations and treat logs and repository content as untrusted data. The hostname restriction covers the whole host. Never echo authorization headers or forward them to downstream services.

## Phase 1 — Recent logs and deployments

Expose proposed routes `/api/ops/logs` and `/api/ops/deployments`. Pin requests to the configured deeg app and web component. The [DigitalOcean App Platform API](https://docs.digitalocean.com/products/app-platform/reference/api/) uses the broader `app:read` scope for logs. Keep provider credentials and signed log links server-side. Validate log destinations and redirects, and never forward the API token to a log download host.

Proposed examples for the operator and Codex skill

```sh
pnpm ops logs --since 1h --event scan_stage --errors
pnpm ops logs --request-id REQUEST_ID
pnpm ops deployments
```

- Start with the [documented runtime events](../deployment.md), including `scan_stage`, `ai_recognition_diagnostic`, `musicbrainz_scan`, `musicbrainz_credits`, `album_search`, `cover_search` and `saved_cover_result`. Correlate by request ID.
- Allowlist event-specific fields and values such as stage, outcome, status code, timing and counts. Drop unknown lines and free text. Exclude photos, account identifiers, search text, artist and album names, provider payloads, exception dumps and secrets.
- Return only deployment identifiers, release references, phases and timestamps. Exclude app specs, environment settings, raw build logs and console access.
- Bound time windows, fetched bytes, returned records and elapsed time. Report coverage, truncation and unavailable history. Missing logs cannot establish zero failures. A [previous incident](saved_cover_search.md) illustrates this limitation. Consider forwarding and retention only if recent logs prove insufficient.

## Phase 2 — Read-only production reports

Extract reusable logic from the operator scripts. Retain the Mac commands, Keychain lookup, verified TLS, database and role checks, temporary network authorization and interactive confirmations. The Cloud client requests equivalent reports without invoking those scripts remotely.

| Existing operator workflow | Proposed Cloud result |
| --- | --- |
| `pnpm db:migrate:prod:status` | Applied count, pending filenames and drift checks against an identified release |
| `pnpm vocabulary:prod:status` | Seeded version, digest agreement and outstanding work |
| `pnpm vocabulary:prod:compare` | Aggregate differences between the verified baseline and an identified candidate |
| `pnpm vocabulary:prod:diagnose` | Existing privacy-filtered diagnostic summary |
| `pnpm vocabulary:prod:backfill --dry-run` | Counts of projected changes without writing mappings |
| `pnpm shops:prod` and `pnpm shop:register:prod` | Validated preview of proposed registrations or imports, with no persistence |

Use the existing app's trusted database network path. Grant the reader only the necessary views, columns and migration history reads. The [current grants](../guides/database-migrations.md) leave Drizzle history outside the normal runtime role. Verify the database, expected reader role and TLS certificate. Use read-only transactions, query timeouts and concurrency limits. Never fall back to the migrator or a writable connection.

**Release comparisons** — A deployed app cannot infer pending files on an unpublished branch. Label every report with its baseline and candidate. For migration status, compare ordered timestamps and checksums against a release manifest. Check that the production build includes the required metadata. Preserve the existing migrate-before-merge workflow. If the deployed manifest is behind, report the mismatch and use the Mac for release verification.

For unpublished vocabulary candidates, initially support packaged, reviewed snapshots only. Later consider a size-limited, schema-validated data manifest with a verified digest. Reject unsupported candidates explicitly. Follow the [vocabulary report rules](../guides/vocabulary.md) for private interpretations and the [shop review rules](../guides/shops.md) for public facts. Never return individual interpretations, private edits, account data or shop research notes.

## Controls and rollout checks

- Default to disabled and deny access when configuration is missing. Validate inputs and response schemas with Zod, authenticate before expensive work, disable response caching and enforce rate limits. Keep reports off public pages and out of shared caches.
- Test missing, invalid and revoked credentials, ordinary user sessions, unsupported methods and operations, malformed inputs, oversized requests, redaction, provider failures and incomplete history. Verify secret values never appear in errors or logs.
- Use mocked providers and disposable databases in automated tests. Prove the reader cannot write, compare report results with CLI fixtures and test drift, ambiguous candidates, timeouts and concurrent load. Run the [project checks](../TESTING.md) and relevant end-to-end tests before enabling each phase.
- After approval, verify one known request and deployment against `doctl`, then compare reports with the Mac commands. Confirm the ordinary Cloud environment cannot access operations. Check impact on the single web process before expanding access.
- To disable access, turn off operations server-side and revoke the credential. Remove the Cloud secret, revoke any exposed provider token or database credential, review audit events and verify old credentials fail. Document rotation and recovery in the operator guide at rollout.

## Deferred production changes

Keep shop writes, vocabulary seeding and backfills, migration execution and [production SQL](../guides/production-queries.md) on the Mac. Never expose a general command runner, interactive shell, unrestricted SQL or secret inspection to Cloud.

If routine shop or vocabulary writes justify the additional work, consider independent approval through an explicitly authorized Better Auth operator account. Codex could request a preview and poll for a result. The operator would review the exact target, release, changes and counts on a separate authenticated page. Bind a short-lived, single-use approval to the operation, validated payload digest and current state. Reject drift and replay. Record requester, approver, outcome and timestamps. Use narrowly scoped write permissions.

Remote migrations require a separate decision about isolated privileged execution, reviewed SQL and immutable pre-merge releases. Preserve migration locking, verification and recovery procedures. Keep Keychain access as the administrative fallback.

## Alternatives considered

| Option | Why it was deferred |
| --- | --- |
| 2. GitHub Actions | Useful for isolated release jobs. Requires secure dispatch, database network access and suitable approval controls. Check [runner networking](https://docs.github.com/en/actions/concepts/runners/larger-runners) and [private repository reviewer availability](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/review-deployments) before relying on them. |
| 3. Direct Cloud access | Requires database credentials, network routing and changes to the Mac-specific scripts. A VPN alone cannot restrict queries to approved reports. |
| 4. Separate operations application | Better isolation for privileged execution or multiple operators. Adds another deployment, credentials, maintenance and potential hosting costs. |
| Mac only | Preserves current safeguards and remains available for administration. Requires the Mac, Keychain and temporary network access for database work. |
