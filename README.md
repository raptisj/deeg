# deeg

**Private music discovery for vinyl and CD listeners.**

deeg is an open-source web app that identifies albums from their covers. Photograph a record in a shop, save it to your library, and see what it has in common with albums you’ve discovered before.

[Product guide](docs/PRODUCT.md) · [Local development](#local-development) · [Documentation](#documentation)

## From cover to discovery

1. **Identify an album.** Take a photo or select an image from your gallery. Your chosen AI provider suggests the artist and title. deeg checks the match against MusicBrainz and saves clear matches automatically. If the result is uncertain, choose a match or confirm the artist and title privately. You can also search by artist or title directly from Home.
2. **Explore the music.** Review the artist, album title and release year when available. **About the sound** offers an AI interpretation based on album metadata. You can edit the description and musical tags privately, restore the original interpretation, or search for the album on Spotify, YouTube or Bandcamp.
3. **Build your library.** **History** records each confirmed scan and verified manual search, including repeat visits. **Library** lets you mark each album as **Want** or **Have** and filter by either status. Search either list by artist or title across your signed-in devices. Removing an entry from one list leaves the other intact.
4. **Find connections.** **Related discoveries** highlights up to three albums from your own history and library. Shared tags explain each match, from a common genre to similar instrumentation.

You can install deeg on your home screen. Recognition and access to your library require an internet connection. If Home is already open when reception drops, take photos and choose **Save for later**. Reconnect and choose **Review** to scan them. Opening or reloading Home still requires a connection.

## Privacy and AI usage

Your history, library and edits are private to your account. Before sending a cover to your selected provider, deeg removes image metadata. The server does not retain the photo. Your browser can restore one unfinished scan and up to 20 saved covers (25 MB total for saved photos) for up to 24 hours after selection. You can save photos at your daily scan limit. Restoring or reconnecting never uploads them. Signing out clears local covers. MusicBrainz receives only text and release identifiers.

Choose OpenAI or Google Gemini in **Settings**. Opening an album in History or Library automatically requests an interpretation if one is missing for the selected provider. **Scans and interpretations may incur charges.** If a personal API key fails, deeg stops the request without switching to hosted billing.

See [Security and privacy](docs/SECURITY.md) and [AI usage and billing](docs/AI.md#billing) for details.

## Local development

For remote work, see [Codex Cloud and Dot](docs/guides/codex-cloud.md).

You can run deeg locally with Node.js 24.24.0, pnpm 12.29.0 and Docker Compose. The repository pins Node.js in [`.nvmrc`](.nvmrc) and pnpm in [`package.json`](package.json). If needed, install pnpm with `npm install --global pnpm@12.29.0`.

### Prepare the environment

Start Docker and run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
node scripts/local-env.mjs
docker compose --env-file .env.local up -d --wait db
```

The setup script adds missing database, authentication and encryption settings to the Git-ignored `.env.local` file. It preserves existing entries, including blank values. Keep the database password stable for the lifetime of the volume and protect the authentication and encryption secrets.

Before migrating, [check the database target](docs/SETUP.md#check-the-database-target). The local Compose database should be `deeg` at `127.0.0.1:5433`.

### Sign-in methods

Configure at least one method in `.env.local` before starting the app. Use [`.env.example`](.env.example) as a reference.

- **Local password testing** — Set `LOCAL_SKIP_EMAIL_VERIFICATION=true` and leave `REQUIRE_EMAIL_VERIFICATION` unset. This [development option](docs/SETUP.md#local-password-testing) requires local authentication and database hosts. Password resets still require Resend.
- **Google** — Create a web OAuth client with origin `http://localhost:3000` and redirect URI `http://localhost:3000/api/auth/callback/google`. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Verified email and password** — Set `RESEND_API_KEY` to a sending key and `RESEND_FROM` to a bare email address on a verified domain. Follow the verification link before signing in.

The application origin must match `BETTER_AUTH_URL` exactly, including the port, with no trailing slash. Use HTTPS outside local development.

### Start the application

For a fresh local database, install the vocabulary after migrations. For an existing installation, review [status and changes](docs/guides/vocabulary.md#local-workflow) before seeding.

```sh
pnpm db:migrate
pnpm vocabulary:seed
pnpm dev
```

Open [Sign in](http://localhost:3000/sign-in). For live scans, configure [an AI provider and MusicBrainz](docs/SETUP.md#ai-providers). Restart the development server after changing `.env.local`.

### Local PostgreSQL

Compose runs PostgreSQL 18.7 with the database and user `deeg`. Run `pnpm db:psql` to connect and `\q` to exit. To stop the database and preserve its volume, run `docker compose --env-file .env.local stop db`.

For schema changes, follow the [migration guide](docs/guides/database-migrations.md#local-workflow). After migrating, follow the [local vocabulary workflow](docs/guides/vocabulary.md#local-workflow) to check the dictionary and backfill saved interpretations.

### Sample accounts for development

After migrations and vocabulary setup, run `pnpm db:seed:dev` on local Compose to add a populated account and an empty account. See [sample accounts](docs/guides/codex-cloud.md#sample-accounts) for sign-in, data and rerun behavior.

### Checks

Keep the database running for integration and browser tests. Each suite creates and removes its own local database. Automated tests require no live provider credentials.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

Playwright runs the production build at `127.0.0.1:3100` using desktop and mobile Chromium viewports. Rebuild after application changes.

## Documentation

[Product briefs](docs/product/README.md) explain implemented features. [Pending work](docs/plans/README.md) tracks remaining checks and future proposals.

[Controlled vocabulary operations](docs/guides/vocabulary.md) covers [local setup](docs/guides/vocabulary.md#local-workflow), [production rollout and provider measurement](docs/guides/vocabulary.md#phase-6-rollout), read-only comparison, seeding, backfill and automatic MusicBrainz genre retrieval.

[Manage record shops](docs/guides/shops.md) covers the operator CLI, research skill and JSON imports.

| Area                | Guides                                                                                                                                   |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Product             | [User guide](docs/PRODUCT.md) · [AI and related discoveries](docs/AI.md) · [Metadata and licensing](docs/METADATA.md)                    |
| Development         | [Setup and troubleshooting](docs/SETUP.md) · [Testing](docs/TESTING.md) · [Agent instructions](AGENTS.md)                                |
| Technical reference | [Architecture](docs/ARCHITECTURE.md) · [API](docs/API.md) · [Database](docs/DATABASE.md) · [Security](docs/SECURITY.md)                  |
| Operations          | [Deployment](docs/deployment.md) · [Release checklist](docs/PROD.md) · [Read-only production queries](docs/guides/production-queries.md) |

## License

deeg is licensed under the [GNU Affero General Public License v3.0](LICENSE). Third-party metadata and artwork remain subject to their respective licenses.
