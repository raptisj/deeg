# DigitalOcean deployment

The [app spec](../.do/app.yaml) enables automatic deployment on pushes to `main`. **Apply compatible [database migrations](guides/database-migrations.md#manual-production-execution) before merging.** Neither build nor startup runs migrations. Follow the [release checklist](PROD.md) before public launch.

## Check the existing app

Authenticate with [doctl](https://docs.digitalocean.com/reference/doctl/how-to/install/) using `doctl auth init`. Verify the team with `doctl account get`.

```sh
export DEEG_APP_ID="29b35dc7-9bae-4ae0-aa6b-b6eac5750deb"
doctl apps list-deployments "$DEEG_APP_ID" --format ID,Phase,Created
doctl apps logs "$DEEG_APP_ID" web --type run --tail 100
```

Filter runtime logs for `scan_stage` and group by `requestId`. Recognition reports the provider when known, the outcome and the number of AI suggestions. A successful `musicbrainz_search` with `matchCount` of zero means none of those suggestions returned a match. It cannot establish whether the suggestion was inaccurate or the catalog lacked the album. Failed stages include an error code. Manual text searches have separate events.

Join `ai_recognition_diagnostic` to `scan_stage` by request ID. Each recognition call reports the configured model, prompt version and output cap. When available, it includes the finish reason, response length, token counts, cover issue, suggestion count and first confidence level. Gemini output tokens include thought tokens when candidate usage is present. A finish reason of `MAX_TOKENS` indicates truncation. For invalid responses, check `failureReason` for envelope validation, incomplete or empty output, excessive length, invalid JSON or schema mismatch. Validation includes only the first issue code and filtered field path. Never log response bodies, photo data, model reasoning, artist names or titles.

Filter for `album_search` to see manual GET completion by request ID, query mode (including searches matching the suggested title), status, match count, cache outcome, retry count and timings in milliseconds. Failed responses omit match count. Shared work reports provider timings under the initiating request. `musicbrainz_manual` records upstream failures and retries. `cover_search` reports completed automatic fallback stages for all cover scans. No query text or album facts are logged. A missing completion cannot identify the cause of an intermediary timeout.

Verify that the 12-second manual search deadline leaves time to respond before the ingress timeout. For saved-cover failures, match browser timings for Review, Search and Confirm separately to the deployment, UTC window and request IDs. Compare timeout and empty-result rates, p95 latency, upstream requests per search and 429/503 counts across comparable traffic windows.

For the initial unidentified rate, divide the number of `saved_cover_result` events with `outcome` equal to `unidentified` by all `saved_cover_result` events in the same interval. Report both counts. Each new saved scan that returns an outcome emits one event. Replays, retries, status checks and confirmations are excluded. Later matches do not revise this first-pass measure.

Filter for `scan_request` to see upload results, elapsed milliseconds and response status. A `gateway` event records a browser-reported unexpected 408 or 504 only if the recovery request reaches Deeg. It cannot identify which intermediary produced the response. The `recovery` event shares that request ID. The original scan has a separate request ID.

Filter for `musicbrainz_scan` for failed search and lookup attempts, including upstream HTTP status when available and the next retry delay. Match the request ID to `scan_stage`. Shared concurrent lookups log upstream attempts under the initiating request.

Filter for `musicbrainz_credits` to diagnose enrichment. Group by the refresh request ID. Each retry logs the stage, attempt, HTTP status when available and delay. The final adapter outcome distinguishes complete, empty, ambiguous and failed. Validation diagnostics include only the first issue code and a filtered field path. A complete adapter response still needs a successful database write.

Check the intended deployment ID. An older version can remain active after a failed rollout. For failures, set `DEPLOY_ID` from the list and inspect that deployment.

```sh
doctl apps get-deployment "$DEEG_APP_ID" "$DEPLOY_ID"
doctl apps logs "$DEEG_APP_ID" web --deployment "$DEPLOY_ID" --type build
doctl apps logs "$DEEG_APP_ID" web --deployment "$DEPLOY_ID" --type deploy
```

Once active, verify sign-in and a database-backed page on [deeg](https://deeg-e6s22.ondigitalocean.app).

## Runtime settings

- Confirm the app is a trusted source for the Frankfurt `deeg-db` cluster. The spec binds `DATABASE_URL`, `DATABASE_CA_CERT` and `BETTER_AUTH_URL` at runtime.
- Encrypt secrets on the `web` service. Keep a stable random `BETTER_AUTH_SECRET` of at least 32 characters and an independent `AI_CREDENTIALS_ENCRYPTION_KEY` of 64 random hex characters. Back up both securely.
- Configure [sign-in providers](../README.md#sign-in-methods) for the public HTTPS origin. For Google, register that origin and its `/api/auth/callback/google` URL. Configure [live scanning](SETUP.md#ai-providers) and all four [image limits](SETUP.md#image-limits).
- Restrict `REQUIRE_EMAIL_VERIFICATION=false` to isolated private testing. Anyone with access can register an unverified address. Before public access, remove the override, configure Resend for password accounts and redeploy.

## Change the app spec

**Never overwrite a configured app with the creation template.** Edit the dashboard or export the current spec privately.

```sh
work="$(mktemp -d)"
doctl apps spec get "$DEEG_APP_ID" > "$work/app.yaml"
```

Preserve environment entries, scopes, secret types and encrypted values. If anything is missing or redacted, use the dashboard. After reviewing the edited copy, validate it before applying the approved update.

```sh
doctl apps spec validate "$work/app.yaml" >/dev/null &&
  doctl apps update "$DEEG_APP_ID" --spec "$work/app.yaml" --wait
```

Verify settings and sign-in, then delete the private export.

## Create a new app

Only for an approved new deployment, authorize GitHub access, verify the target database and validate the template with `doctl apps spec validate .do/app.yaml`. Running `doctl apps create --spec .do/app.yaml` **starts billing immediately**. Record the new app ID and configure runtime secrets before testing sign-in.
