# Local setup

Start with the [README quick start](../README.md#local-development) and [sign-in options](../README.md#sign-in-methods). Edit `.env.local` in the project root using [.env.example](../.env.example) as a reference. Restart `pnpm dev` after changes.

## Check the database target

Before migrating, check which database your shell selects. Exported variables override the file. This command prints only the host, port and database name.

```sh
node --env-file=.env.local -e 'const u = new URL(process.env.DATABASE_URL); console.log(u.host, u.pathname)'
```

Expect `127.0.0.1:5433 /deeg` for local Compose. If it differs, check your shell and file before continuing. Use `pnpm db:psql` to connect to Compose and `\q` to exit.

## Local password testing

`LOCAL_SKIP_EMAIL_VERIFICATION=true` works only in development when both auth and database hosts are local. Leave `REQUIRE_EMAIL_VERIFICATION` unset because an explicit value takes precedence. Password resets still require Resend.

## AI providers

Automated tests need no live keys. For live recognition, configure [MusicBrainz](#musicbrainz), set `AI_REQUEST_TIMEOUT_MS` to a positive integer and supply a bare vision model ID in `OPENAI_MODEL` or `GEMINI_MODEL`. Choose a model that supports structured JSON.

- **Personal keys** — Set `SHOW_BYOK=true`. In [Settings](http://localhost:3000/settings), validate a key from [OpenAI](https://platform.openai.com/api-keys) or [Google AI Studio](https://aistudio.google.com/apikey). Hiding these controls leaves saved keys and billing selections active.
- **Hosted scans** — Keep `HOSTED_AI_ENABLED=false` until [approved](PROD.md). Enabling requires `OPENAI_API_KEY` or `GEMINI_API_KEY` and three positive integers. Set `HOSTED_SCAN_LIMIT_PER_DAY` per account. Set `HOSTED_DAILY_BUDGET_MICRO_USD` and `HOSTED_REQUEST_MAX_MICRO_USD` in millionths of a dollar. The request maximum must cover the most expensive allowed call without exceeding the daily budget.

Select the provider and billing mode in Settings and choose **Save default**.

## MusicBrainz

Set `MUSICBRAINZ_USER_AGENT` to the app name, version and a monitored contact, for example `deeg/0.1 (contact@example.com)`. Replace the placeholder. Leave `MUSICBRAINZ_CACHE_TTL_SECONDS` unset to revalidate each time, or set a positive freshness interval in seconds.

## Image limits

`pnpm dev` uses these defaults. Production builds, including `pnpm start`, require all four positive integers for scanning. Choose production values after [load testing](PROD.md#quality-and-cost).

| Variable | Development default |
| --- | ---: |
| `SCAN_MAX_BYTES` | 5242880 |
| `SCAN_MAX_PIXELS` | 16000000 |
| `SCAN_MAX_EDGE` | 1600 |
| `SCAN_TIMEOUT_MS` | 30000 |

## Troubleshooting

- **Database unavailable** — Check `docker compose --env-file .env.local ps db`. For missing tables, verify the target and follow the [migration guide](guides/database-migrations.md#local-workflow).
- **Sign-in fails** — Check for incomplete credential pairs. Use the same hostname and port in the browser, `BETTER_AUTH_URL` and Google redirect settings.
- **Provider unavailable** — Check the model ID, timeout and billing configuration. Personal keys require a valid `AI_CREDENTIALS_ENCRYPTION_KEY`. Preserve the original secret to keep saved keys readable.
- **Stale offline page** — Test with `pnpm build` then `pnpm start` in a separate browser profile. To reset it, unregister the worker and remove only the test origin’s `deeg-offline-` caches.

## Optional album credits

All three switches default to false. Apply reviewed migration 0008 before enabling them. Restart the server after changing environment values. Confirm hosted MusicBrainz access and configure the existing User-Agent before live fetching.

1. `MUSICBRAINZ_CREDITS_FETCH=true` permits refresh on visible album visits, including Library-only records. No library crawl runs.
2. `MUSICBRAINZ_CREDITS_DISPLAY=true` shows saved credits and adds evidence to existing sound matches. It works independently of fetching.
3. `MUSICBRAINZ_CONNECTIONS=true` with display enabled allows additional credit and composition matches without AI insights. Keep this experimental option off until the [evaluation](plans/musicbrainz_enrichment.md#5-acceptance-and-rollout) supports changing membership.

To roll back, disable connections to preserve the original ranking, disable display to hide credits and disable fetching to stop new calls. No data removal is needed.

## Register a record shop

**Local** — After local migrations, run `pnpm shop:register` once per branch. It uses the Compose password and targets only `deeg` on 127.0.0.1 port 5433. No shops are installed by default.

Review the displayed registry, including inactive entries, for alternate names and address spellings. Enter a permanent lowercase slug with hyphens, branch name, full street address, neighbourhood, city and country. Include the unit number for shared buildings. Confirm with **y** to save. The command returns the existing UUID on an exact repeat and rejects conflicting slugs or matching addresses in the same city and country. It never overwrites or reactivates a branch.

**Production** — Apply migration `0009_record_shops` through the [reviewed production migration workflow](guides/database-migrations.md#manual-production-execution) before releasing the application. Registration is independent of deployment. An empty registry works.

1. Use the existing [macOS operator setup](guides/database-migrations.md#production-setup-on-macos) and [temporary network access](guides/database-migrations.md#manual-network-access). The command uses the pinned CA and the migration role’s Keychain entry. It ignores local database credentials.
2. Run `pnpm shop:register:prod` in an interactive terminal. Check the displayed production host, database and role. Inspect the existing branches and enter the reviewed details. Local entries never sync to production.
3. At the final prompt type `register <slug>` with the exact slug displayed. Any other response cancels. Check Discover after saving. Remove temporary network access as described in the migration guide.
