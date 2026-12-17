# deeg

A mobile-first, open-source music discovery PWA. Photograph an unfamiliar vinyl or CD cover, identify the album, understand its sound, save it for later and connect it to previous discoveries.

Discover supports camera and gallery scanning. Choose a default AI provider in Settings and optionally switch providers for one cover in Discover. The app identifies the cover with the selected AI provider, checks the release group with MusicBrainz and saves a verified scan. Ambiguous results require confirmation. Manual search and retries are available. Open **View album** for verified facts and Spotify, YouTube and Bandcamp searches. Opening a scanned album automatically requests **About the sound** from your default AI provider when a matching interpretation is missing. Usage charges may apply. Results are private to your account. History keeps each confirmed scan. Bookmark albums independently and search both lists by artist or title across signed-in devices. Album details show up to three related discoveries from your own history and bookmarks, with shared tags and a scan or save date. The production build includes an installable web app and a public offline page. Scanning and account data require a connection.

## MVP

Cover recognition, verified album metadata, AI album insights, Spotify/YouTube/Bandcamp links, scan history, bookmarks and related discoveries.

## Local development

See the [setup guide](docs/SETUP.md) for [keys and sign-in](docs/SETUP.md#keys-and-sign-in), [AI configuration](docs/SETUP.md#ai-providers), [MusicBrainz](docs/SETUP.md#musicbrainz), [record scanning](docs/SETUP.md#record-scanning), [album details and migration](docs/SETUP.md#album-details), [history and bookmarks](docs/SETUP.md#history-and-bookmarks), [related discoveries](docs/SETUP.md#related-discoveries), [PWA checks](docs/SETUP.md#testing-the-pwa), [psql commands](docs/SETUP.md#open-psql) and [troubleshooting](docs/SETUP.md#troubleshooting).

Use Node.js 24.24.0 (see `.nvmrc`) and pnpm 12.29.0 (see `package.json`). With that Node version active, install pnpm if needed using `npm install --global pnpm@12.29.0`.

Start Docker Desktop or a local Docker engine with Compose, then run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
node scripts/local-env.mjs
docker compose --env-file .env.local up -d --wait db
pnpm db:migrate
pnpm dev
```

Open [Sign in](http://localhost:3000/sign-in). Configure at least one sign-in method below and restart Next.js before logging in. Without a sign-in method, the page displays a setup notice and the dashboard stays locked.

The local setup script appends missing values for `POSTGRES_PASSWORD`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `AI_CREDENTIALS_ENCRYPTION_KEY` to ignored `.env.local`. It preserves existing entries, including blanks. Start with the script on a fresh checkout. If you already have a file, check for empty values and confirm the migration target is local before migrating. Use the same database password for the lifetime of the volume. Keep the auth secret stable and private. Next.js sets `NODE_ENV` automatically.

### Sign-in methods

- For [local password testing](docs/SETUP.md#local-password-testing), set `LOCAL_SKIP_EMAIL_VERIFICATION=true` in `.env.local` and restart `pnpm dev`. This works without mail credentials.
- For Google, create a web OAuth client with origin `http://localhost:3000` and redirect URI `http://localhost:3000/api/auth/callback/google`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- For verified email and password, set `RESEND_API_KEY` and `RESEND_FROM` to a sending key and a bare email address on a verified domain. Follow the emailed verification link before signing in. Signing in with a correct password on an unverified account requests a fresh link. A successful password reset revokes existing sessions.

See [provider setup](docs/deployment.md) and [.env.example](.env.example). Keep secret values server-side. The origin must match `BETTER_AUTH_URL` exactly, including the port, without a trailing slash. Use HTTPS outside local development.

### Local PostgreSQL

PostgreSQL 18.7 listens on `127.0.0.1:5433` with database and user `deeg`. Check connectivity or stop the service with the following commands. Stopping preserves the named volume.

```sh
docker compose --env-file .env.local exec -T db psql -U deeg -d deeg -c 'SELECT 1'
docker compose --env-file .env.local stop db
```

Migrations are checked in. For schema changes see [migration guide](docs/guides/database-migrations.md#local-workflow).

### Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

Keep Compose running for integration and browser tests. Each suite creates and removes its own local test database using the Compose password. Provider credentials are unnecessary. Playwright starts the production build on `127.0.0.1:3100`. Rebuild after application changes. Tests use desktop and mobile Chromium viewports.

## Documentation

- [Local setup and command reference](docs/SETUP.md)
- [Agent rules](AGENTS.md)
- [How deeg works](docs/PRODUCT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [Read-only production queries with `pnpm db:prod:psql`](docs/guides/production-queries.md)
- [API](docs/API.md)
- [Metadata and licensing](docs/METADATA.md)
- [AI and similarity](docs/AI.md)
- [Security](docs/SECURITY.md)
- [Deployment](docs/deployment.md)
- [Production readiness and release checklist](docs/PROD.md)
- [Testing](docs/TESTING.md)

## License

[GNU AGPL-3.0](LICENSE). Third-party metadata and artwork have independent licenses; the software license does not grant rights to them.
