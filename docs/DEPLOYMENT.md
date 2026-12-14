# Deployment

Approved: DigitalOcean App Platform and Managed PostgreSQL, Frankfurt FRA1; one app instance initially. Use managed TLS and encrypted environment secrets. Confirm service/region availability and current pricing when provisioning. Planned GitHub CI/CD, `.do/app.yaml`, Dockerfile and Docker Compose for local/self-hosted use. No resource has been provisioned by this specification.

## Local

Pin Node LTS/pnpm, install dependencies using lockfile; Docker Compose PostgreSQL; configure `.env.local`, generate auth schema with installed CLI, apply Drizzle migrations. Document Google callback URL and Resend verified sender setup using current official docs. Keep real env files ignored.

## Hosted

Create managed database, configure encrypted TLS connection and least-privilege app credentials/trusted sources. Configure app build/start and health check; run migrations as controlled pre-deployment job with database access, not build-time. Validate job network permissions. Use explicit release gating; test rollback and backward-compatible migrations. Enable managed backups and test recovery. Configure custom domain, Google authorized origins/callbacks, Resend sender/domain, Better Auth base URL and secrets.

Verify camera permissions over HTTPS, PWA manifest/icons, static-only service-worker caching, logs redaction and usage caps. Single instance with centralized MusicBrainz throttle; shared coordination required before horizontal scaling. No durable background scanning or permanent image storage.

## Cost and launch gates

Previous indicative base budget $25.15/month (app $10 + DB $15.15); not a current quote. Excludes AI/email/domain/taxes. Confirm pricing and resource sizing. Benchmark models, set per-user/global limits, verify MusicBrainz access terms and provider privacy, configure monitoring/backup recovery, pass beta tests before launch.
