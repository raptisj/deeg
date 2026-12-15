# Deployment

Use the [production readiness checklist](PROD.md) for release gates, configuration, migration rehearsal, device tests and rollback. No deployment has been authorized.

Approved: DigitalOcean App Platform and Managed PostgreSQL, Frankfurt FRA1; one app instance initially. Use managed TLS and encrypted environment secrets. Confirm service/region availability and current pricing when provisioning. Planned GitHub CI/CD, `.do/app.yaml`, Dockerfile and Docker Compose for local/self-hosted use. No resource has been provisioned by this specification.

## Local

Follow [local setup](../README.md#local-development) and use the exact browser origin in `BETTER_AUTH_URL`. Each provider is optional as a pair of settings. A partially configured pair fails validation.

For [Google web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), configure the consent screen and test users as needed. Register the local JavaScript origin `http://localhost:3000` and the [Better Auth callback](https://www.better-auth.com/docs/authentication/google) `http://localhost:3000/api/auth/callback/google`. Register the corresponding HTTPS origin and callback separately for a hosted environment. Store the client secret only on the server.

For [Resend](https://resend.com/docs/dashboard/domains/introduction), add a sending domain, publish the DNS records shown in the dashboard and wait for verification. Create a sending API key for that domain and configure `RESEND_API_KEY` and `RESEND_FROM` (for example `accounts@your-domain.example`). Verification and reset messages include single-purpose links. Never log email bodies, full callback URLs or auth request payloads. Validate delivery and OAuth consent with authorized test accounts before launch.

## Hosted

Create managed database, configure encrypted TLS connection and least-privilege app credentials/trusted sources. Configure app build/start and health check; run migrations as controlled pre-deployment job with database access, not build-time. Validate job network permissions. Use explicit release gating; test rollback and backward-compatible migrations. Enable managed backups and test recovery. Configure custom domain, Google authorized origins/callbacks, Resend sender/domain, Better Auth base URL and secrets.

Verify camera permissions over HTTPS, PWA manifest/icons, static-only service-worker caching, logs redaction and usage caps. Single instance with centralized MusicBrainz throttle; shared coordination required before horizontal scaling. No durable background scanning or permanent image storage.

## Cost and launch gates

Previous indicative base budget $25.15/month (app $10 + DB $15.15); not a current quote. Excludes AI/email/domain/taxes. Confirm pricing and resource sizing. Benchmark models, set per-user/global limits, verify MusicBrainz access terms and provider privacy, configure monitoring/backup recovery, pass beta tests before launch.
