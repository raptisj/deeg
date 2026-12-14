# deeg

A mobile-first, open-source music discovery PWA. Photograph an unfamiliar vinyl or CD cover, identify the album, understand its sound, save it for later and connect it to previous discoveries.

Status: planning complete; implementation not started. This documentation is not a claim that the application already runs.

## MVP

Cover recognition, verified album metadata, AI album insights, Spotify/YouTube/Bandcamp links, scan history, bookmarks and related discoveries. No collection management, social network, marketplace or pressing identification.

## Stack

Next.js App Router / TypeScript / pnpm / Tailwind CSS / shadcn/ui / PostgreSQL / Drizzle / Better Auth (Google + email/password) / Resend / Zod / official OpenAI and Google SDKs / MusicBrainz / Vitest / Playwright. DigitalOcean App Platform and Managed PostgreSQL in Frankfurt (FRA1). Hybrid BYOK and hosted AI. AGPL-3.0.

## Local development (planned)

Install a supported Node.js LTS and pnpm; pin exact versions during Phase 1. Start PostgreSQL using the planned Docker Compose configuration, copy `.env.example` to `.env.local`, configure required secrets, install dependencies, apply migrations, start Next.js. The planned commands below become usable once implemented:

```sh
pnpm install
docker compose up -d db
pnpm db:migrate
pnpm dev
```

Planned checks: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e`, `pnpm build`.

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

Approved license: GNU AGPL-3.0. Add the official complete license text during foundation setup. Third-party metadata and artwork have independent licenses; the software license does not grant rights to them.
