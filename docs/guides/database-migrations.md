# Database migrations

| When | Where to start |
| --- | --- |
| New database cluster | [One-time database setup](#one-time-database-setup) |
| New operator Mac or credential rotation | [Production setup on macOS](#production-setup-on-macos) |
| Schema change | [Local workflow](#local-workflow), then [promotion across environments](#promote-migrations-across-environments) |
| Each production migration | [Release checklist](#manual-production-execution) |
| Timeout, failed SQL or unexpected history | [Compatibility and recovery](#compatibility-and-recovery) |

Migrations update the schema. Check the dictionary and saved interpretation mappings separately using the [local vocabulary workflow](vocabulary.md#local-workflow) or [production procedure](vocabulary.md#production-procedure).

## Local workflow

From the repository root, follow [the quick start](../../README.md#local-development) for Node, pnpm and Docker. On a fresh checkout run

```sh
pnpm install --frozen-lockfile
node scripts/local-env.mjs
docker compose --env-file .env.local up -d --wait db
pnpm db:migrate:status
pnpm db:migrate
pnpm db:migrate:status
```

Local commands use the Compose database `deeg` on 127.0.0.1 port 5433. Exported values override missing defaults loaded from ignored `.env.local`. Check the [target](../SETUP.md#check-the-database-target) first. Use a PostgreSQL URL with a username, encoded password and database. Leave query parameters off locally. Run `pnpm db:studio` for [Drizzle Studio](https://orm.drizzle.team/docs/drizzle-kit-studio) against the default Compose URL only. It can edit data. Keep it on loopback and stop with Ctrl+C.

For Better Auth schema changes, align [the generator configuration](../../scripts/auth-schema.ts) with the runtime settings. Run `pnpm auth:generate` and review the diff in [auth.ts](../../src/db/schema/auth.ts) before generating a migration.

After editing `src/db/schema`, run `pnpm db:generate --name descriptive_name` and `pnpm exec drizzle-kit check`. Generation is offline. Review SQL, locks, constraints, data transformations and snapshots. Include new SQL and all corresponding `drizzle/meta` changes in version control together with schema changes. Preserve existing files byte for byte. Resolve conflicting unpublished branches before release. Never rewrite applied migrations. Run `pnpm test:integration` with Compose up and rehearse the exact release on a representative isolated upgrade fixture. Apply reviewed changes with `pnpm db:migrate`.

## Execution and history

`scripts/migrate.mjs` uses the pinned [Drizzle ORM migrator](https://orm.drizzle.team/docs/migrations) and one dedicated pg client. It validates journal order and file membership, waits up to 60 seconds for a [session advisory lock](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS), then checks that the database history is an exact prefix of the release by timestamp and SHA-256. All writers must use this command and a direct connection. Transaction pooling and independent Kit migration runs can break serialization.

Drizzle creates its history schema and table if needed, then commits pending SQL and rows in `drizzle.__drizzle_migrations` together in journal order. Metadata setup may survive failure. Lock waits during DDL are limited to five seconds. Use transactional SQL only, without explicit transaction boundaries or operations such as CREATE INDEX CONCURRENTLY. Closing the connection releases the lock. With no pending files the runner skips migration DDL.

`pnpm db:migrate:status` is a project command using a read-only snapshot. It reports counts and pending names, including on an empty database. It can show the previous committed state during a deployment. Pending work alone exits successfully. A mismatch or error exits nonzero. This checks history, not physical schema drift.

## One-time database setup

The initial setup for `deeg-db` is complete. The first seven migrations (`0000_auth` through `0006_shared_tags`) produced 15 public tables. The operator verified seven applied, zero pending and the application permissions. These counts describe the initial release only. **Skip this section for routine releases.** On a replacement Mac, start at [production setup on macOS](#production-setup-on-macos).

### Provision a new environment

1. For a fresh production installation, [create a managed cluster](https://docs.digitalocean.com/products/databases/postgresql/how-to/create/) in the deeg project. The original configuration was PostgreSQL 18 Standard, Frankfurt FRA1, default VPC, Basic Regular shared CPU, 1 vCPU, 1 GB RAM, 10 GiB storage and a single primary. Reuse the existing cluster for this installation.
2. In [Users & Databases](https://docs.digitalocean.com/products/databases/postgresql/how-to/manage-users-and-databases/), create the database `deeg` and users `deeg_migrator` and `deeg_app`. Keep `defaultdb` and `doadmin`. Use a separate cluster and credentials for staging.
3. Save the direct hostname, CA and Keychain password using [Mac setup](#production-setup-on-macos). For the first administrator connection, obtain your IPv4 with `curl -4 https://api.ipify.org` and follow [manual network access](#manual-network-access). Keep the app's trusted source once the service exists.

### Grant permissions before the first migration

Use the following zsh function from a trusted Mac. It connects directly to the production database with certificate and hostname verification. Enter the selected user's password at the prompt.

```zsh
deeg_production_psql() {
  PGSSLMODE=verify-full \
  PGSSLROOTCERT="$HOME/.config/deeg/production-ca.crt" \
  psql -X -v ON_ERROR_STOP=1 -W -h "$(cat "$HOME/.config/deeg/production-host")" \
    -p 25060 -d deeg -U "$1"
}

deeg_production_psql doadmin
```

In psql, check `\conninfo` for the expected host, database, role and TLS session. Run this only on a fresh dedicated database. The PUBLIC change affects every user of this schema.

```sql
BEGIN;
GRANT CONNECT ON DATABASE deeg TO deeg_app, deeg_migrator;
GRANT CREATE ON DATABASE deeg TO deeg_migrator;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CREATE ON SCHEMA public FROM deeg_app;
GRANT USAGE, CREATE ON SCHEMA public TO deeg_migrator;
GRANT USAGE ON SCHEMA public TO deeg_app;
COMMIT;
```

The migrator needs database CREATE for Drizzle's history schema. In the same psql session switch roles and check the result before continuing.

```text
\connect deeg deeg_migrator
\conninfo
```

Proceed only as `deeg_migrator`. PostgreSQL [default privileges](https://www.postgresql.org/docs/18/sql-alterdefaultprivileges.html) apply to future objects created by that role. These grants cover the public schema and leave Drizzle history separate. They do not repair previously created tables.

```sql
BEGIN;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO deeg_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO deeg_app;
COMMIT;
```

Run `\ddp` and check for owner `deeg_migrator`, schema `public`, and grants to `deeg_app` of `arwd` on tables and `rU` on sequences. Exit with `\q`. Follow [manual production execution](#manual-production-execution) to initialize the empty database from the full reviewed history.

### Verify runtime access

After initialization, or after changes to roles or grants, run `deeg_production_psql deeg_app` in the same shell while your IP is authorized. Check `\conninfo`, then run these read-only checks.

```sql
SELECT current_user,
       has_database_privilege(current_database(), 'CREATE') AS create_schema,
       has_schema_privilege('public', 'CREATE') AS create_tables,
       has_schema_privilege('public', 'USAGE') AS use_public,
       has_schema_privilege('drizzle', 'USAGE') AS use_history;

SELECT relname, pg_get_userbyid(relowner) AS owner,
       has_table_privilege(oid, 'SELECT') AS can_read,
       has_table_privilege(oid, 'INSERT') AS can_insert,
       has_table_privilege(oid, 'UPDATE') AS can_update,
       has_table_privilege(oid, 'DELETE') AS can_delete,
       has_table_privilege(oid, 'TRUNCATE') AS can_truncate
FROM pg_class
WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
ORDER BY relname;

SELECT count(*) FROM public."user";
```

Expect `deeg_app` with flags `f, f, t, f`. Check that every expected application table appears, belongs to `deeg_migrator` and has flags `t, t, t, t, f`. The count query should succeed even on an empty table. Exit with `\q` and clean up temporary network access.

## Production setup on macOS

Operators running production migrations or [registering production shops](../SETUP.md#register-a-record-shop) use this setup. Use a trusted checkout. The production commands ignore DATABASE_URL, DATABASE_CA_CERT, MIGRATION_ALLOW_REMOTE and .env.local. They use the direct public host of the FRA1 cluster deeg-db, port 25060, database deeg and role deeg_migrator. App Platform continues to use deeg_app. Keep migration credentials out of the service, repository, chat and shell history.

1. In DigitalOcean, verify the cluster, database and roles. See [manual network access](#manual-network-access) for the trusted source procedure. In **Overview → Connection Details** select Public network and the direct database. Download the CA certificate and copy only the hostname.
2. On each new Mac, run the following in zsh. Skip this step if the files already exist and match the intended cluster.

```zsh
install -d -m 700 "$HOME/.config/deeg"
install -m 600 "$HOME/Downloads/ca-certificate.crt" "$HOME/.config/deeg/production-ca.crt"
read -r 'dbhost?Paste the public hostname of deeg-db: '
printf '%s\n' "$dbhost" > "$HOME/.config/deeg/production-host"
unset dbhost
```

3. In **Users & Databases** get the raw password for deeg_migrator. Run this command in Terminal and enter just the password at the hidden prompt. Keep `-w` last. The empty trusted application list requests Keychain access approval. Choose Allow for an individual lookup.

```sh
/usr/bin/security add-generic-password -U -T "" -s deeg.production.migrations -a deeg_migrator -w
```

The password stays in your [macOS Keychain](https://support.apple.com/guide/keychain-access/what-is-keychain-access-kyca1083/mac). Repeat step 3 after password rotation. Replace the CA from the verified cluster when it rotates. Recheck the hostname after cluster changes. To remove the local credential, delete the matching item in Keychain Access. This does not revoke the database password.

## Manual network access

Run `pnpm db:migrate:prod:status` from your Mac. Before connecting to PostgreSQL it runs the equivalent of `curl -4 https://api.ipify.org` and prints your public IPv4 for copying. If [ipify](https://www.ipify.org/) fails or returns an invalid address, status continues with a warning. Make sure curl and PostgreSQL use the same network path.

If the connection times out, compare the printed IPv4 with the saved rules. Your ISP or VPN may have changed your address. DigitalOcean [does not accept IPv6 trusted sources](https://docs.digitalocean.com/products/databases/postgresql/how-to/secure/). If your address needs access, open **deeg-db → Network Access → Add Trusted Sources**. Choose **Enter specific IP addresses or CIDR notations**, paste the printed IPv4 and save. Retry status. Keep existing application and network rules intact. After verification or failure, remove only the temporary entry you added. If it is the last trusted source, keep it until a permanent trusted source is in place to avoid leaving the cluster unrestricted. Neither production command calls doctl or changes trusted sources. Only production status contacts ipify.

## Manual production execution

For a release with no schema changes and no outstanding migrations, skip the apply command. Run the following from the repository root for each database change. The production commands use Keychain and the saved CA automatically.

1. **Prepare.** Use the tested release candidate. Confirm backup and restore readiness, compatibility with the running version and approval to proceed. Pause competing releases.
2. **Inspect.** Run `pnpm db:migrate:prod:status`. If needed, [authorize the displayed IPv4 manually](#manual-network-access) and retry. Verify the dashboard hostname, database `deeg`, role `deeg_migrator` and every pending filename. Stop on any mismatch. With zero pending, skip step 3.
3. **Apply.** Run `pnpm db:migrate:prod`. The runner verifies TLS and the database session, takes the migration lock and lists pending names again. Type exactly `migrate deeg` within 60 seconds only if the list still matches. Any other response cancels the batch. On failure stop the rollout and follow [recovery](#compatibility-and-recovery).
4. **Verify.** Run `pnpm db:migrate:prod:status` again. Require `0 pending` and the expected applied count. For a new environment or changed grants, [verify runtime access](#verify-runtime-access).
5. **Finish.** Clean up [temporary network access](#manual-network-access) even on failure. After successful verification, merge the reviewed application change to main. The configured App Platform service deploys from main. Check sign-in and a database-backed page after deployment. The migration commands themselves never deploy the app.

If setup fails, check the exact filenames, Keychain account and service, macOS access prompt, CA, trusted sources and network path. Never print the password to diagnose a lookup. The generic commands reject the production cluster's standard public hostname. Use separate credentials and network access controls for every environment.

## Promote migrations across environments

Generate once and promote the same reviewed SQL, journal and snapshots in order. Each database tracks its own applied prefix. No rows, credentials or migration history tables are copied between environments.

1. **Local** — Edit the schema, generate and review SQL, then run `pnpm db:migrate` and `pnpm test:integration`. Commit the reviewed migration files with the schema. Test both a fresh database and an upgrade.
2. **Staging, when available** — Use a separate cluster and migration role with the same grants. Check out the release candidate. In a temporary zsh subshell use only the staging direct URL and staging CA. The URL must contain the encoded password and may include sslmode. Verify the target before entering it. The generic apply command runs immediately, so review status first.

```zsh
(
  set -e
  export MIGRATION_ALLOW_REMOTE=true
  DATABASE_CA_CERT="$(cat "$HOME/.config/deeg/staging-ca.crt")"
  test -n "$DATABASE_CA_CERT"
  export DATABASE_CA_CERT
  read -rs 'DATABASE_URL?Staging migration URI: '
  echo
  export DATABASE_URL
  pnpm db:migrate:status
  read -r 'confirm?Apply reviewed staging migrations? Type staging: '
  [[ "$confirm" == staging ]] || exit 1
  pnpm db:migrate
  pnpm db:migrate:status
)
```

3. **Production** — After staging verification and approval, use the same release candidate with the Keychain commands above. For example, if staging already applied 0007 and production is at 0006, production applies only 0007. The MVP service deploys automatically from main. Apply compatible changes **before merging** schema-dependent code. Never run migrations during build or startup. Check the [deployment guide](../deployment.md) for dashboard configuration.

## Compatibility and recovery

The [previous service can keep serving traffic](https://docs.digitalocean.com/products/app-platform/details/intro-faq/) throughout migration and rollout.

1. Expand with optional columns or new tables compatible with old writes. Deploy code that maintains both representations and tolerates missing values.
2. Backfill in bounded, restartable batches separately from deployment. Reconcile concurrent writes and verify counts and constraints. Switch reads after verification.
3. Deploy code that stops using old fields. Wait for old instances to drain and the rollback window to close. Rehearse locking and restore before dropping fields or tightening constraints in a later reviewed release.

On failure halt rollout. Record the stage and SQLSTATE if available. Check status with the exact artifact, especially after connection loss where commit is uncertain. Check permissions, blocking transactions, data assumptions and release checksums. Restore missing files from version control. Never edit history rows to bypass a mismatch. Retry after transient issues clear. Correct only provably unpublished and unapplied SQL. For already applied changes use a forward repair migration and rehearse it first.

Application rollback leaves committed database changes intact. Deploy an older compatible service only after checking its reads and writes. An older migration artifact will reject newer history. Do not automatically reverse SQL. Before risky changes verify managed backup retention and point-in-time recovery coverage. [Restore to an isolated cluster](https://docs.digitalocean.com/products/databases/postgresql/how-to/restore-from-backups/), validate history, counts and decryption with separately protected keys, and measure recovery time and potential lost writes. For actual recovery coordinate a write freeze, reconciliation and approved cutover before redirecting traffic.
