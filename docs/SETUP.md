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

For a staged rollout set `AI_ENRICHMENT_PAUSED=true` and `VOCABULARY_LEGACY_SCORING=true` in the server environment and restart. Both default to false. See [verification and recovery](guides/vocabulary.md#phase-7-verification-and-recovery).

Automated tests need no live keys. For live recognition, configure [MusicBrainz](#musicbrainz), set `AI_REQUEST_TIMEOUT_MS` to a positive integer and supply a bare vision model ID in `OPENAI_MODEL` or `GEMINI_MODEL`. Choose a model that supports structured JSON.

- **Personal keys** — Set `SHOW_BYOK=true`. In [Settings](http://localhost:3000/settings), validate a key from [OpenAI](https://platform.openai.com/api-keys) or [Google AI Studio](https://aistudio.google.com/apikey). Hiding these controls leaves saved keys and billing selections active.
- **Hosted scans** — Keep `HOSTED_AI_ENABLED=false` until [approved](PROD.md). Enabling requires `OPENAI_API_KEY` or `GEMINI_API_KEY` and three positive integers. Set `HOSTED_SCAN_LIMIT_PER_DAY` per account. Set `HOSTED_DAILY_BUDGET_MICRO_USD` and `HOSTED_REQUEST_MAX_MICRO_USD` in millionths of a dollar. The request maximum must cover the most expensive allowed call without exceeding the daily budget.

Select the provider and billing mode in Settings and choose **Save default**.

New enrichment and tag search use the active PostgreSQL dictionary. Follow the [local vocabulary workflow](guides/vocabulary.md#local-workflow) before starting the application. Check the prompt size offline with `pnpm vocabulary:measure`. See [Phase 6 rollout](guides/vocabulary.md#phase-6-rollout) for the separate live measurement procedure.

## MusicBrainz

Set `MUSICBRAINZ_USER_AGENT` to the app name, version and a monitored contact, for example `deeg/0.1 (contact@example.com)`. Replace the placeholder. After migration 0015, an unset or blank `MUSICBRAINZ_CACHE_TTL_SECONDS` defaults to 365 days (31536000 seconds) for search results and verified albums. Existing positive overrides still apply. Set it to `0` to revalidate each time. Empty results expire within one hour.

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

## MusicBrainz genres

Apply migration 0014 and synchronize the 0.2.0 vocabulary. MusicBrainz genres are included automatically during uncached album verification. See the [rollout checks](guides/vocabulary.md#phase-4-rollout).

## Optional album credits

All three switches default to false. Apply reviewed migration 0008 before enabling them. Restart the server after changing environment values. Confirm hosted MusicBrainz access and configure the existing User-Agent before live fetching.

1. `MUSICBRAINZ_CREDITS_FETCH=true` permits refresh on visible album visits, including Library-only records. No library crawl runs.
2. `MUSICBRAINZ_CREDITS_DISPLAY=true` shows saved credits and adds evidence to existing sound matches. It works independently of fetching.
3. `MUSICBRAINZ_CONNECTIONS=true` with display enabled allows additional credit and composition matches without AI insights. Keep this experimental option off until the [evaluation](plans/musicbrainz_enrichment.md#acceptance-and-rollout) supports changing membership.

To roll back, disable connections to preserve the original ranking, disable display to hide credits and disable fetching to stop new calls. No data removal is needed.

## Register a record shop

After migrations through `0018_overture_shop_locations`, run `pnpm shops` locally or `pnpm shops:prod` for production. The five-field shortcuts `pnpm shop:register` and `pnpm shop:register:prod` remain available. No shops are installed by default.

See [Manage the record shop registry](guides/shops.md) for production access, generated slugs, link verification, research, JSON imports, corrections and branch closures.

## Optional LogSnag analytics

Leave `LOGSNAG_TOKEN` unset by default. [Production approval](PROD.md), a decision on consent and retention, and a reviewed privacy notice are pending. After approval, set the server-only token and `LOGSNAG_PROJECT` to the project slug and restart. Both are required in production mode. Development and automated tests disable delivery.

To exclude accounts from all future LogSnag events, including registration, set the private server environment variable `ANALYTICS_EXCLUDED_EMAILS` to a comma-separated list (for example, `tester@example.invalid, demo@example.invalid`) and restart the app after each change. Keep real addresses out of source control. Matching ignores case and surrounding whitespace and requires the full address. List aliases separately. Blank entries are ignored. Unset or empty lists apply no exclusions.

With a nonempty list, the server skips events if it cannot determine the account email. It never sends the email or list to LogSnag. Changes leave historical events, usage records and billing untouched.

- `users` records registration, default provider selection or change, and personal key additions, replacements and removals.
- `scans` records new attempts, requests for confirmation, failures, explicit retries and completions. A failed scan can later complete. Missing provider, billing or match information appears as `unknown`.
- `actions` records Library saves, status changes, removals and related album clicks.

Delivery is best effort. Events share a pseudonymous account ID and omit album, scan and shop identifiers. Counts are approximate and cannot reconstruct individual scan funnels.

## Public record shops

Before launch, complete the [map checks](TESTING.md#map-rollout) and [public Discover rollout checks](TESTING.md#public-discover-rollout) for the features you enable.

The shop directory opens in List view by default. Map is available without extra configuration. Open `/discover?view=map` for signed-in browsing when public Discover is off, or `/discover/shops?view=map` when public Discover is on.

`SHOP_MAP_STYLE_URL` defaults to `https://tiles.openfreemap.org/styles/positron`. Use a trusted public HTTPS MapLibre style with no secrets. A malformed URL disables the switch. Check all style resources and attribution before changing providers. [OpenFreeMap setup](https://openfreemap.org/quick_start/)

Guest browsing is off by default. To preview locally, set `PUBLIC_DISCOVER_ENABLED=true` and restart. Discover uses `/discover`, the shop directory uses `/discover/shops` and branch profiles use `/discover/shops/[slug]`. No migration or manual ID list is needed. Canonical and shared links use `BETTER_AUTH_URL`.

Before production rollout, confirm the ingress overwrites a single client IP header on every access path and blocks direct origin access. Set `DISCOVER_CLIENT_IP_HEADER` to that header name only after verification. Never trust a client-supplied forwarding chain. A missing or invalid value for a configured header returns 503. With no header configured all visitors share one budget, suitable for local testing only.

The Next.js proxy applies one burst of ten and refills one request per second across Discover paths, including prefetches. Excess requests return 429 with a one-second retry delay. Keep full HTML and React responses out of shared caches. Only public records are cached in process for up to 30 seconds. Registry edits and closures may take that long to appear. Restart the process to purge immediately. Coordinate limits and invalidation before scaling beyond one instance.

After checking the public directory and an active branch as a guest, verify signed-in activity in a separate session. Set `PUBLIC_DISCOVER_ENABLED=false` and restart to restore mandatory sign-in. Private history and the shop registry are unchanged.

## Public albums

Set `PUBLIC_ALBUMS_ENABLED=true` at runtime alongside `PUBLIC_DISCOVER_ENABLED=true` and restart the web process. Both default to false. The catalogue at `/discover/albums` shares the [Discover rate limit](#public-record-shops). No migration, backfill, ID list or new provider credential is required. Set just `PUBLIC_ALBUMS_ENABLED=false` and restart to remove public album links and return 404 on both album routes while keeping shops public.

Every verified shared release group with matching MusicBrainz provenance is eligible. The index searches artist and title locally, returning up to 24 results per page. URLs include the full release-group UUID. Canonical and preview links use `BETTER_AUTH_URL`. `MUSICBRAINZ_CREDITS_DISPLAY` controls saved credits, including older results labelled as previously saved. Public visits never refresh metadata or probe artwork. With `COVER_ART_ENABLED=true`, visitors’ browsers load previously confirmed covers directly from external hosts. Review [artwork rights and privacy](METADATA.md#optional-album-artwork) before enabling this for public traffic. See the [MusicBrainz data licence](https://musicbrainz.org/doc/About/Data_License) for core catalogue data. That licence excludes cover art.

## Public city guides

With `PUBLIC_DISCOVER_ENABLED=true`, every city with at least three active public branches gets a guide automatically. No additional setting, migration, skill, AI request or scheduled job is required.

Discover groups the public directory by city and country, ignoring case and accents and recognizing the Greek aliases used by shop registration. Use consistent country names and city spellings in the registry. Other aliases such as “PT” and “Portugal” form separate groups. Locations with the same city name and country share a guide because the registry has no state or region field.

The directory, branch pages and `/sitemap.xml` link to eligible guides such as `/discover/cities/thessaloniki-gr`. If a closure leaves fewer than three shops, the guide returns 404 and its links disappear as the directory cache expires (up to 30 seconds). Remaining shops stay searchable. The sitemap shares the Discover rate limit.
