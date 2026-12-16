# DigitalOcean MVP deployment

[.do/app.yaml](../.do/app.yaml) defines one web instance in [Frankfurt](https://docs.digitalocean.com/products/app-platform/details/availability/) on the [fixed 1 GiB plan](https://docs.digitalocean.com/products/app-platform/details/pricing/). The [Node buildpack](https://docs.digitalocean.com/products/app-platform/reference/buildpacks/nodejs/) detects pnpm from the lockfile. The service builds with `pnpm build` and runs Next.js on port 8080. Every push to `raptisj/deeg` main triggers deployment once the app exists. Protect main. Apply compatible database changes **before merging**. Builds and startup never run migrations.

## Authenticate and validate

Install [doctl](https://docs.digitalocean.com/reference/doctl/how-to/install/) locally. Authorize DigitalOcean's GitHub integration for this repository. From the repository root, validate the schema offline, then enter a DigitalOcean API token at the interactive prompt and verify the selected team. Keep tokens out of files and command history.

```sh
doctl apps spec validate .do/app.yaml --schema-only
doctl auth init
doctl account get
doctl apps spec validate .do/app.yaml
```

See [authentication](https://docs.digitalocean.com/reference/doctl/reference/auth/init/), [account](https://docs.digitalocean.com/reference/doctl/reference/account/get/) and [validation](https://docs.digitalocean.com/reference/doctl/reference/apps/spec/validate/). Full validation needs account access. Check that the selected plan, region, repository and existing database are available.

## Database access and manual migrations

Confirm the [managed database](https://docs.digitalocean.com/products/app-platform/how-to/manage-databases/) is the existing FRA1 cluster `deeg-db`, database `deeg`. The service uses `deeg_app`. Runtime [bindings](https://docs.digitalocean.com/products/app-platform/how-to/use-environment-variables/) supply DATABASE_URL, DATABASE_CA_CERT and BETTER_AUTH_URL. Keep the managed hostname for TLS verification. The application preserves the cluster CA even when the [pg connection URL includes sslmode](https://node-postgres.com/features/ssl).

- **Once per cluster** — Follow [database and role setup](database-migrations.md#one-time-database-setup) for a fresh environment. The initial deeg-db migrations and runtime permissions have already been verified.
- **Once per Mac** — Configure the [CA, hostname and Keychain](database-migrations.md#production-setup-on-macos).
- **Each schema change** — Follow the [production migration checklist](database-migrations.md#manual-production-execution) before merging to main. It covers manual IPv4 access, inspection, confirmation, verification and cleanup. Use the [same migration files across environments](database-migrations.md#promote-migrations-across-environments).

## Create and configure

After authorization, ensure the tested code is on main. [Creation](https://docs.digitalocean.com/reference/doctl/reference/apps/create/) starts a billable deployment immediately.

```sh
doctl apps create --spec .do/app.yaml
```

Record the app ID. Confirm the app is a trusted source on the cluster. In App Platform settings edit the web service's runtime environment. Enable **Encrypt** for secrets. The first deployment lacks dashboard secrets, so authentication will be unavailable until settings are saved and the redeployment succeeds.

- Set a stable random BETTER_AUTH_SECRET of at least 32 characters and an independent AI_CREDENTIALS_ENCRYPTION_KEY of 64 random hex characters. Back both up securely.
- Configure Google or Resend using the pairs below. Encrypt provider secrets and API keys. Verify BETTER_AUTH_URL matches the public HTTPS origin exactly.
- For BYOK scanning set the chosen provider model, AI_REQUEST_TIMEOUT_MS, MUSICBRAINZ_USER_AGENT and all four SCAN settings in [.env.example](../.env.example). See [runtime checks](PROD.md) for formats. Leave hosted billing and artwork disabled.
- Keep POSTGRES_PASSWORD, LOCAL_SKIP_EMAIL_VERIFICATION and MIGRATION_ALLOW_REMOTE off the service. Never upload the local env file.

Check build logs, HTTPS, sign-in and a database-backed page before testing scans. Follow [production gates](PROD.md) before public release.

## Preserve dashboard secrets during updates

Code pushes use the deployed configuration. For [spec](https://docs.digitalocean.com/products/app-platform/reference/app-spec/) changes, **never submit the creation template over a configured app**. [Fetch](https://docs.digitalocean.com/reference/doctl/reference/apps/spec/get/) the current full spec into a private directory outside the repository.

```sh
APP_ID='replace-with-app-id'
work="$(mktemp -d)"
doctl apps spec get "$APP_ID" > "$work/app.yaml"
```

Edit that copy locally. Merge only intended changes. Preserve app and component env entries, scopes, SECRET types and encrypted `EV[...]` values exactly. If anything is missing or redacted, stop and edit in the dashboard instead. Avoid simultaneous dashboard edits. Never commit or share the export. Validate and [update](https://docs.digitalocean.com/reference/doctl/reference/apps/update/) using the merged file.

```sh
doctl apps spec validate "$work/app.yaml" >/dev/null &&
  doctl apps update "$APP_ID" --spec "$work/app.yaml" --wait
```

Verify dashboard settings and sign-in again, then delete the private export.

## Sign-in providers and local testing

Follow [local setup](../README.md#local-development) and use the exact browser origin in `BETTER_AUTH_URL`. Each provider is optional as a pair of settings. A partially configured pair fails validation.

For [Google web OAuth](https://developers.google.com/identity/protocols/oauth2/web-server), configure the consent screen and test users as needed. Register the local JavaScript origin `http://localhost:3000` and the [Better Auth callback](https://www.better-auth.com/docs/authentication/google) `http://localhost:3000/api/auth/callback/google`. Register the corresponding HTTPS origin and callback separately for a hosted environment. Store the client secret only on the server.

For [Resend](https://resend.com/docs/dashboard/domains/introduction), add a sending domain, publish the DNS records shown in the dashboard and wait for verification. Create a sending API key for that domain and configure `RESEND_API_KEY` and `RESEND_FROM` (for example `accounts@your-domain.example`). Verification and reset messages include single-purpose links. Never log email bodies, full callback URLs or auth request payloads. Validate delivery and OAuth consent with authorized test accounts before launch.
