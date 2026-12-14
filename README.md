# deeg

A mobile-first, open-source music discovery PWA. Photograph an unfamiliar vinyl or CD cover, identify the album, understand its sound, save it for later and connect it to previous discoveries.

Phase 1 provides a responsive application shell. Discover, history, bookmarks, album details, settings and sign-in are public previews with no personal data. Authentication, migrations, scanning, AI and PWA support are planned.

## MVP

Cover recognition, verified album metadata, AI album insights, Spotify/YouTube/Bandcamp links, scan history, bookmarks and related discoveries. No collection management, social network, marketplace or pressing identification.

## Stack

Next.js App Router / TypeScript / pnpm / Tailwind CSS / shadcn/ui / PostgreSQL / Drizzle / Better Auth (Google + email/password) / Resend / Zod / official OpenAI and Google SDKs / MusicBrainz / Vitest / Playwright. DigitalOcean App Platform and Managed PostgreSQL in Frankfurt (FRA1). Hybrid BYOK and hosted AI. AGPL-3.0.

## Local development

Use Node.js 24.24.0 (see `.nvmrc`) and pnpm 12.29.0 (see `package.json`). With that Node version active, install pnpm if needed using `npm install --global pnpm@12.29.0`.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open [Discover](http://localhost:3000/discover). The shell runs without credentials or a database. Next.js sets `NODE_ENV` automatically. If provided, `NEXT_PUBLIC_APP_URL` must be an HTTP(S) origin without credentials and `DATABASE_URL` must be a PostgreSQL URL. Keep secrets in ignored local files and out of public variables. The remaining fields in `.env.example` are reserved for later phases.

### Local PostgreSQL

Use Docker Compose with a running Docker engine. On first setup, create a private `.env.local` with a random password. If one already exists, preserve it and ensure it contains `POSTGRES_PASSWORD`. Reuse the same password for the lifetime of the volume.

```sh
test -e .env.local || (umask 077; (printf 'POSTGRES_PASSWORD='; openssl rand -hex 32) > .env.local)
docker compose --env-file .env.local up -d --wait db
docker compose --env-file .env.local exec -T db psql -U deeg -d deeg -c 'SELECT 1'
docker compose --env-file .env.local stop db
```

PostgreSQL 18.7 listens on `127.0.0.1:5433` with database and user `deeg`. Stopping the service preserves the named volume. Phase 2 will add migrations.

### Checks

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install --only-shell chromium
pnpm test:e2e
```

Playwright starts the production build on `127.0.0.1:3100`. Rebuild after application changes. Tests use desktop and mobile Chromium viewports.

## Documentation

- [Agent rules](AGENTS.md)
- [Product requirements](docs/PRD.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [API](docs/API.md)
- [AI and similarity](docs/AI.md)
- [Security](docs/SECURITY.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)
- [Roadmap](docs/ROADMAP.md)

## License

[GNU AGPL-3.0](LICENSE). Third-party metadata and artwork have independent licenses; the software license does not grant rights to them.
