# Local setup and command reference

Run shell commands from the repository root, next to `compose.yaml`. See [first setup](#first-setup), [keys and sign-in](#keys-and-sign-in), [AI providers](#ai-providers), [MusicBrainz](#musicbrainz), [scanning](#record-scanning), [psql](#open-psql), [checks](#checks) and [troubleshooting](#troubleshooting).

## Everyday commands

Once setup is complete, start Docker Desktop or your Docker engine, then run:

```sh
docker compose --env-file .env.local up -d --wait db
pnpm dev
```

Open [the sign-in page](http://localhost:3000/sign-in). Use a second terminal for database commands. Stop Next.js with Ctrl+C. To stop PostgreSQL while keeping its data, run:

```sh
docker compose --env-file .env.local stop db
```

## First setup

Use Node.js 24.24.0 from [`.nvmrc`](../.nvmrc), pnpm 12.29.0 from [`package.json`](../package.json), and Docker with Compose. The database container includes `psql`.

```sh
node --version
pnpm --version
docker compose version
```

If pnpm is missing, run `npm install --global pnpm@12.29.0` with the pinned Node version active.

```sh
pnpm install --frozen-lockfile
node scripts/local-env.mjs
docker compose --env-file .env.local up -d --wait db
```

The [setup script](../scripts/local-env.mjs) creates the ignored `.env.local` file and appends missing settings. **It preserves existing values, including blank entries.** Start with the script on a fresh checkout. Use [`.env.example`](../.env.example) as a reference. If you already copied the template, remove only blank entries for the five generated settings and rerun the script. Keep the original password for any existing database volume.

Before migrating, confirm the effective database target without printing credentials. An exported shell variable can override the file.

```sh
node --env-file=.env.local -e 'const u = new URL(process.env.DATABASE_URL); console.log(u.host, u.pathname)'
```

For the default local database expect `127.0.0.1:5433 /deeg`. If it differs, check your shell and file before proceeding. Apply the checked-in migrations and start the app:

```sh
pnpm db:migrate
pnpm dev
```

After pulling changes, repeat the frozen install if dependencies changed and run `pnpm db:migrate` if new migrations were added.

## Keys and sign-in

Edit `.env.local` in the repository root. **Never commit real credentials**, paste them into shell commands or put secrets in `NEXT_PUBLIC_*`. Restart `pnpm dev` after edits. You can check that Git ignores the file with `git check-ignore .env.local`.

### Generated settings

| Variable | Local value or purpose |
| --- | --- |
| `POSTGRES_PASSWORD` | Random password used when Compose initializes the volume. Keep it for the volume’s lifetime. |
| `DATABASE_URL` | PostgreSQL connection for Drizzle and Better Auth. The script encodes the database password in the URL. |
| `BETTER_AUTH_SECRET` | Random 32-byte secret encoded as hex. Keep it stable across restarts. |
| `AI_CREDENTIALS_ENCRYPTION_KEY` | Independent random 32-byte key encoded as 64 hex characters. Back it up securely before saving user keys. |
| `BETTER_AUTH_URL` | `http://localhost:3000`. Use the exact browser origin with no trailing slash. |

Next.js sets `NODE_ENV`. Leave `NEXT_PUBLIC_APP_URL` unset for local development unless needed. If supplied, use a public HTTP(S) origin with no credentials or path.

**Choose at least one sign-in method to access the dashboard.** Google and Resend each require a complete pair of settings when configured. Automated tests need neither provider.

### Local password testing

To test without email delivery, add this line to `.env.local` and restart `pnpm dev`.

```dotenv
LOCAL_SKIP_EMAIL_VERIFICATION=true
```

Open [Sign in](http://localhost:3000/sign-in) and select **Create account** or use an existing password. New accounts open Discover immediately. Signup and login send no verification mail. Leave both Resend variables blank to test without a sender. Password reset requires Resend.

With Resend configured, open **Profile**, choose **Send verification email** and follow the link. The reminder disappears once verified. To test mandatory verification, configure Resend, remove the flag or set it to `false`, then restart the app. Existing unverified sessions lose dashboard and API access.

Use disposable accounts and a private local database. This option requires development mode and loopback hosts for both `BETTER_AUTH_URL` and `DATABASE_URL`. Production builds ignore the local flag. The separate [private testing override](deployment.md) `REQUIRE_EMAIL_VERIFICATION` takes precedence when explicitly set to `true` or `false`.

### Google OAuth

1. In [Google Cloud Console](https://console.cloud.google.com/auth/clients), select a project, configure the consent screen and add test users if the app is in testing.
2. Create a **Web application** OAuth client. Register `http://localhost:3000` as the JavaScript origin and `http://localhost:3000/api/auth/callback/google` as the authorized redirect URI.
3. Save the client ID as `GOOGLE_CLIENT_ID` and the secret as `GOOGLE_CLIENT_SECRET` in `.env.local`. Restart the app and select **Continue with Google**.

```dotenv
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
```

If you change the app port, update the browser origin, `BETTER_AUTH_URL` and both Google entries together. See [Better Auth’s Google setup](https://www.better-auth.com/docs/authentication/google).

### Email, verification and password reset

1. Add your sending domain in [Resend Domains](https://resend.com/domains), publish the DNS records Resend provides and wait for [domain verification](https://resend.com/docs/dashboard/domains/introduction).
2. In [Resend API Keys](https://resend.com/api-keys), create a sending-only key scoped to that domain. Save it as `RESEND_API_KEY`. Use a bare sender address on that domain for `RESEND_FROM`. Replace the example address below.
3. Leave `LOCAL_SKIP_EMAIL_VERIFICATION` unset or set it to `false`. Restart the app. Select **Create account**, follow the verification email and sign in. Use **Forgot password?** for recovery. A successful reset revokes existing sessions.

```dotenv
RESEND_API_KEY=
RESEND_FROM=accounts@your-domain.example
```

## AI providers

Phase 3 adds AI settings and internal adapters. You can run the app and tests with **no live AI keys**. Models, provider timeout and hosted limits have no built-in deployment values. Leave them unset until approved. Live recognition requires a configured provider and selected billing method.

### Upgrading from Phase 2

Run these commands from the repository root with Docker running. Check the migration target as described in [first setup](#first-setup).

```sh
pnpm install --frozen-lockfile
node scripts/local-env.mjs
docker compose --env-file .env.local up -d --wait db
pnpm db:migrate
```

If `AI_CREDENTIALS_ENCRYPTION_KEY` already exists but is empty, remove the blank line and rerun the script. **Never replace an existing encryption key casually.** Without the original secret, saved keys cannot be decrypted. Keep this secret separate from `BETTER_AUTH_SECRET`. Restart Next.js after any environment change.

### Personal API keys (BYOK)

Set `SHOW_BYOK=true` and restart the server to show personal key management, provider choices and quota prompts. These are hidden by default. This flag affects the UI only. Existing personal keys and billing selections remain active, and the current billing label stays visible. The credential APIs remain available.

1. The server operator sets `OPENAI_MODEL` or `GEMINI_MODEL` to an approved vision model that supports structured JSON. Use a bare model ID, without a URL or `models/` prefix. Set `AI_REQUEST_TIMEOUT_MS` to the approved positive integer timeout in milliseconds. These settings apply to both billing modes.
2. Obtain an API key from the [OpenAI project dashboard](https://platform.openai.com/api-keys) or [Google AI Studio](https://aistudio.google.com/apikey). Review the provider’s billing and key permissions. [OpenAI API billing](https://developers.openai.com/api/docs/quickstart) is separate from ChatGPT. Google OAuth credentials do not provide Gemini API access.
3. Sign in, open [Settings](http://localhost:3000/settings), enter the key under its provider and choose **Validate and save**. The app requests model metadata using that key. This sends a real provider request without generating content. Provider limits and billing terms apply. Check for **Key saved**, then select the **Your key** option for that provider in **Default provider** and click **Save default**.
4. Use **Replace key** to validate a new value or **Delete key** to remove the stored credential. Deletion does not revoke the key at the provider or switch billing. Revoke compromised keys in the provider dashboard.

Personal keys belong in the settings form only. The server never displays a saved key. If a provider is unavailable, check its model ID, timeout and encryption configuration. A partially configured provider remains disabled.

### Hosted AI

Keep `HOSTED_AI_ENABLED=false` until model benchmarks, spending limits and the per-request cost bound have been approved. These settings apply only to hosted usage.

| Variable | Required value when enabled |
| --- | --- |
| `OPENAI_API_KEY` or `GEMINI_API_KEY` | Server-owned API key for each enabled provider, from the dashboards above |
| `HOSTED_AI_ENABLED` | Exactly `true` for explicit opt-in |
| `HOSTED_SCAN_LIMIT_PER_DAY` | Positive integer limit on distinct hosted scans per account per UTC day |
| `HOSTED_DAILY_BUDGET_MICRO_USD` | Shared daily budget in millionths of a US dollar, as a positive integer |
| `HOSTED_REQUEST_MAX_MICRO_USD` | Conservative upper bound per request in the same units, positive and no greater than the daily budget |

The bound must cover the most expensive permitted model and input/output combination. A provider invoice can exceed a poorly chosen bound. Unknown costs retain their full reservation for the UTC day. Verify availability and the displayed scan allowance under Settings after restart. See [AI billing](AI.md#billing) before enabling.

## MusicBrainz

Use the public MusicBrainz API for the MVP. For qualifying non-commercial development and private beta use, **budget $0/month for MusicBrainz**. The [public API terms](https://musicbrainz.org/doc/MusicBrainz_API) allow free non-commercial access without an API key. We expect no paid contract or self-hosted MusicBrainz database to be necessary for that use.

### Before a hosted launch

- Confirm the intended hosted use with MetaBrainz. Its [supporter tiers](https://metabrainz.org/supporters/account-type) include a non-profit option starting at $0/month for open-source authors. Ask whether registration applies to public API access and register if appropriate. Hosted eligibility is still unconfirmed.
- Revisit access terms before commercial use, even before earning revenue. MetaBrainz lists its [Bronze tier](https://metabrainz.org/supporters/tiers/2) for startups with public products from $100/month. This is a planning reference, not a quote for deeg.
- Apply migration `0005_album_artwork` with `pnpm db:migrate` even when artwork is off. Leave `COVER_ART_ENABLED=false` until rights and privacy review are complete. See [optional artwork](METADATA.md#optional-album-artwork). The [CC0 license for core metadata](https://musicbrainz.org/doc/About/Data_License) permits commercial reuse of those facts. API access, supplementary data and [cover art](https://musicbrainz.org/doc/Cover_Art) have separate conditions. See the [licensing review](METADATA.md#access-and-licensing-review).

### Capacity planning

The [public rate limit](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) averages one request per second per outbound IP, shared across users. Assuming one search and one verification lookup per uncached album, the theoretical ceiling is **30 albums per minute, 1,800 per hour or 43,200 per day**. These figures assume continuous traffic, no retries and exclusive use of the IP. They are not measured throughput. Slow responses and retries reduce capacity, and simultaneous requests can queue. Cache hits reduce outbound requests. Review [throttling and cache behavior](METADATA.md#limits-and-failure-behavior) before scaling.

### Local configuration

Leave both variables unset for offline tests.

1. In `.env.local`, set `MUSICBRAINZ_USER_AGENT` to an application name and version followed by a monitored contact email or project URL in parentheses. For example, replace the placeholder contact in `MUSICBRAINZ_USER_AGENT="deeg/0.1 (contact@example.com)"` with a real contact. This string is sent to MusicBrainz. Never include a secret.
2. Set `MUSICBRAINZ_CACHE_TTL_SECONDS` only when a freshness interval has been agreed. Use a positive whole number of seconds. An omitted or invalid interval disables reuse between completed requests. It does not erase stored albums.
3. Restart `pnpm dev`. For an authorized live check, sign in and open [an example search](http://localhost:3000/api/albums/search?artist=Radiohead&title=Kid%20A) in the same browser. This sends a real search request when configured. Expect JSON with a `candidates` array. The search does not create an album.

An anonymous request returns 401. Missing or invalid contact configuration returns 503 on a cache miss. Respect throttling and wait before retrying. Hosted access and third-party artwork remain pending separate review.

When adding a key, environment variable or setup dependency, update this guide and [`.env.example`](../.env.example) together. Document where to obtain it, when it is required, how to verify it and whether a restart is needed. Use placeholders only.

## Record scanning

Start PostgreSQL, apply the existing migrations and run `pnpm install --frozen-lockfile` to install the pinned Sharp image processor. Phase 5 uses the existing tables. The automated test suites use synthetic images and mocked providers.

1. Configure [sign-in](#keys-and-sign-in), [an AI provider](#ai-providers) and [MusicBrainz](#musicbrainz). Sign in and select one default provider and billing mode in Settings. For server keys, select **OpenAI · Hosted** or **Google Gemini · Hosted** in **Default provider** and click **Save default**. The **Current default** indicator shows the saved provider and billing mode. Manual catalog searches require MusicBrainz but no new AI call.
2. Run `pnpm dev` and open [Discover](http://localhost:3000/discover). On a phone, use a reachable HTTPS origin and update the auth origin and Google callback accordingly. Phone localhost refers to the phone.
3. Choose **Take photo** or **Choose image**. Camera capture is a browser hint and may open a file chooser. Use a still JPEG, PNG or WebP for reliable gallery support. The browser prepares a JPEG locally. Check the preview and choose OpenAI or Gemini for this cover. The selector lists configured providers in your saved billing mode. Personal keys must be saved separately for each provider. Hosted scans share a daily allowance and spending limit across providers. **Scan cover** submits to just the selected provider. Retries keep that choice. The next cover and album insights use your Settings default. Only use images you can share with your selected provider.
4. A single high-confidence exact match still needs a successful MusicBrainz lookup. Otherwise select a candidate or search by artist and title. **Scan saved** means the release group was verified and linked to your scan. Choose **View album** to see the [album details](#album-details).

### Image limits

The following values are approved for local development only. No configuration is needed for `pnpm dev`. For a production build, including `pnpm start`, explicitly set all four positive integers before starting the server. Missing or invalid production settings disable scanning. Approve deployment values against platform request limits, image-processing memory and hosted cost estimates before launch.

| Setting | Development value | Meaning |
| --- | ---: | --- |
| `SCAN_MAX_BYTES` | 5242880 | 5 MiB maximum file size after browser compression and after server encoding. Multipart framing has a separate 16 KiB allowance. |
| `SCAN_MAX_PIXELS` | 16000000 | Maximum decoded pixel count for the submitted image |
| `SCAN_MAX_EDGE` | 1600 | Maximum long edge after resizing in pixels |
| `SCAN_TIMEOUT_MS` | 30000 | Processing deadline per scan mutation in milliseconds. The separate AI timeout can be shorter. |

Restart Next.js after changes. If a browser cannot decode an original photo, export a smaller JPEG and select it. For recognition failures the browser keeps a compressed copy in memory for an explicit retry. This resends the image and may incur another charge. A MusicBrainz retry reuses saved candidate information without an image or another AI call. Discarding the cover clears the local copy. It cannot reverse a request already sent. See [scan API](API.md#phase-5-scanning) and [photo handling](SECURITY.md#scan-privacy).

## Album details

Phase 6 requires migration `0003_account_insights.sql`. No new API keys or environment variables are required. For an existing installation, verify the local database target in [first setup](#first-setup), then run the following from the repository root.

```sh
docker compose --env-file .env.local up -d --wait db
pnpm db:migrate
pnpm dev
```

1. After a confirmed scan, choose **View album**. The page shows the stored MusicBrainz facts and external search links. Opening a scanned album automatically requests missing insights. Saved interpretations, including edits, are reused.
2. Check your default provider and billing mode in [AI settings](#ai-providers) before opening an album. **About the sound** uses those settings even if you switched providers for cover recognition. An uncached request sends the verified release group ID, artist, title and first release date to that provider. Charges may apply. No photo or audio is sent for this step.
3. Refresh the page to see the saved interpretation. Repeat scans reuse it for your account with the same provider, model and prompt version. Each account generates its own results.
4. If generation fails, the verified album and search links remain available. Check settings or wait for the provider or quota to recover before choosing **Retry insights**. A new attempt after a provider failure may incur another charge. A network interruption retries the same request while the page stays open.

### Editing an interpretation

Apply `0006_shared_tags` with `pnpm db:migrate` before using album details. Open a saved interpretation and choose **Edit**. Change the summary or context, remove tags or add up to 12 per group. Use Enter or the plus button to add a tag. **Save changes** includes pending tags and refreshes related discoveries. **Cancel** discards the draft.

Open **View original AI interpretation** to compare versions. **Restore original** asks for confirmation before removing your changes. Edits are private to the selected interpretation version. Switching AI providers or models can display a different version. Editing and restoring never call an AI provider.

## History and bookmarks

Phase 7 adds `0004_detached_quota.sql`. No new keys or environment variables are needed. Check the [database target](#first-setup), then run these commands from the repository root.

```sh
docker compose --env-file .env.local up -d --wait db
pnpm db:migrate
pnpm dev
```

- Open [History](http://localhost:3000/history) to search confirmed scans by artist or album. Each scan has its own timestamp, even for repeat visits. Discover shows the three most recent scans.
- Open an album and choose **Bookmark album**. [Bookmarks](http://localhost:3000/bookmarks) keeps one entry per album. Removing it leaves your scans intact.
- To delete a scan, choose **Delete scan** and **Confirm delete**. This permanently removes that event across devices. It preserves any bookmark and does not restore spent hosted quota.
- A bookmark alone keeps the album details, listening searches and matching cached insights accessible. Scan again to generate new insights. Once the last scan and bookmark are both gone, the album is no longer accessible from your account.
- Sign in to the same account on a second device. Open or refocus either list to see changes. Refresh the page if it has stayed open continuously. A network connection is required.

## Related discoveries

Phase 8 requires no new keys, environment variables, migrations or services.

1. Open a confirmed album from [History](http://localhost:3000/history) or [Bookmarks](http://localhost:3000/bookmarks). Check **Related discoveries** below the album details.
2. Connections use [existing insights](#album-details) for the same account, selected provider, configured model and prompt version. Opening a scanned album without matching insights can incur normal AI charges. Viewing connections itself never sends an AI request.
3. Look for up to three other albums, the musical tags they share and a saved or scanned date. Choose a result to open its details. Changing providers can hide earlier matches until you switch back.
4. An empty list is expected when there are too few shared tags, no matching cached insights or no other eligible albums. See [scoring](AI.md#similarity) and [fixture tests](TESTING.md#related-discoveries) to check the behavior without a live provider.

## Testing the PWA

The web app manifest, icons and worker need no new environment keys or migrations. The worker registers only in production builds on secure origins. Use a separate browser profile or port from development to avoid a previously registered worker affecting `pnpm dev`.

For the automated local checks, start Compose and run the following after [first setup](#first-setup). Playwright uses its own temporary database and browser profiles.

```sh
docker compose --env-file .env.local up -d --wait db
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

For a manual check, run `pnpm build` then `pnpm start` with the [local settings](#keys-and-sign-in) and visit [the app](http://localhost:3000). Match the port to `BETTER_AUTH_URL`. To test scanning in a production build, explicitly configure the four [image limits](#image-limits). The manifest and offline page can be checked without live provider keys.

1. Open the site online first. Confirm the manifest at `/manifest.webmanifest`, browser icons and active worker at `/sw.js`. Look for the browser’s install option or Add to Home Screen where available. On a phone use an approved reachable HTTPS origin.
2. Check Cache Storage. The app caches only the public `/offline.html` document. Switch offline, then reload Discover. Expect an offline page with **Try again**. An already open page can still show its current contents and will display a connection notice.
3. Reconnect and choose **Try again**. Expect Discover or sign-in according to your session. No upload or account changes are replayed. The worker does not provide offline access to history, bookmarks, albums or AI.
4. To reset a local test profile, unregister the worker in browser developer tools and remove only the `deeg-offline-` caches for that test origin. Close other tabs for that origin before retesting.

See [production readiness](PROD.md) for physical-device checks, provider benchmarks and release approval.

## Open psql

With the Compose database running, open an interactive session from the repository root. Type `\q` to exit.

```sh
pnpm db:psql
```

The shortcut runs this Docker command.

```sh
docker compose --env-file .env.local exec db psql -U deeg -d deeg
```

**With a locally installed psql**, connect through the published host port and enter the value of `POSTGRES_PASSWORD` at the password prompt:

```sh
psql -h 127.0.0.1 -p 5433 -U deeg -d deeg -W
```

Use the same host, port, user and database in a desktop database client. The container uses port `5432` internally. The host uses `5433`.

### Inside psql

At the `deeg=#` prompt, type one command at a time. Backslash commands need no semicolon. SQL statements end in a semicolon.

| Command | Purpose |
| --- | --- |
| `\conninfo` | Confirm the active database and user |
| `\l` | List databases |
| `\dn` | List schemas |
| `\dt public.*` | List the 15 application and auth tables |
| `\d public.album_insights` | Check the account column and owner-specific uniqueness constraint |
| `\d public.ai_usage` | Check for `detached_quota_id` after the Phase 7 migration |
| `\d public.scans` | Inspect columns, indexes and constraints |
| `SELECT count(*) FROM drizzle.__drizzle_migrations;` | Count applied migrations |
| `SELECT count(*) FROM public."user";` | Count accounts without displaying personal data |
| `\?` | Show psql help |
| `\q` | Return to your shell |

If a result opens in a pager, press `q` to return to the prompt. Avoid dumping auth or credential rows, which can expose tokens and other secrets. See the [PostgreSQL 18 psql reference](https://www.postgresql.org/docs/18/app-psql.html).

### Database checks from the shell

```sh
docker compose --env-file .env.local ps db
docker compose --env-file .env.local exec -T db pg_isready -U deeg -d deeg
docker compose --env-file .env.local exec -T db psql -U deeg -d deeg -c 'SELECT 1'
docker compose --env-file .env.local exec -T db psql -U deeg -d deeg -c '\dt public.*'
```

Use `-T` for one-off commands and scripts. Omit it for an interactive session.

## Checks

Keep PostgreSQL running for integration and browser tests. The suites create disposable databases on the local Compose instance. Playwright uses the production build on port `3100`.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

Install Chromium once per required browser version. Rebuild before browser tests after changing the app. See [testing](TESTING.md) for what the suites cover.

### Schema maintenance

| Command | When to use it |
| --- | --- |
| `pnpm db:migrate` | Apply pending reviewed migrations to the configured database |
| `pnpm db:migrate:status` | Check history and pending files in a read-only transaction |
| `pnpm db:migrate:prod:status` | Read production history using [macOS Keychain](guides/database-migrations.md#production-setup-on-macos) |
| `pnpm db:migrate:prod` | Apply reviewed production SQL after explicit confirmation |
| `pnpm db:studio` | Open Drizzle Studio for the local Compose database |
| `pnpm db:psql` | Open psql in the running local Compose database container |
| `pnpm exec drizzle-kit check` | Check migration metadata consistency |
| `pnpm auth:generate` | Regenerate the Better Auth schema only after relevant model changes. This overwrites the generated file. |
| `pnpm db:generate --name descriptive_name` | Generate a migration after changing the schema. Review its SQL before applying. |

See the [migration guide](guides/database-migrations.md#local-workflow) before changing schemas. Routine startup requires no code generation.

## Troubleshooting

- **Docker cannot connect** — Start Docker Desktop or the Docker engine and retry `docker compose --env-file .env.local ps db`.
- **Connection refused** — Start the service with `up -d --wait db` as shown above. Check that the host port is `5433`.
- **Password authentication failed** — Check that the original volume password matches both local database settings. Editing `POSTGRES_PASSWORD` alone does not change an initialized database. Preserve the volume.
- **Missing tables** — Check the target database, then run `pnpm db:migrate` and inspect `\dt public.*`.
- **Sign-in unavailable or configuration error** — Complete both entries for one provider, remove any incomplete pair and restart Next.js.
- **Origin or redirect mismatch** — Use `localhost` consistently for the app. Google and Better Auth treat `localhost` and `127.0.0.1` as different hosts.
- **No verification email** — Confirm the sending domain, sender address and API key permissions in Resend. Signing in with the correct password for an unverified account requests a fresh link.
