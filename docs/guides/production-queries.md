# Query production from macOS

Use `pnpm db:prod:psql` for interactive reporting against **production**. For local Docker use `pnpm db:psql`. Use the [migration workflow](database-migrations.md) for schema changes. The reader can see the granted fields across accounts, so restrict access to trusted operators and keep query output private.

## One-time setup

1. In DigitalOcean open **Databases → deeg-db → Users & Databases**. [Create a new user](https://docs.digitalocean.com/products/databases/postgresql/how-to/manage-users-and-databases/) named `deeg_readonly`. Use the existing database `deeg`. Keep the generated password private. The name alone grants no read-only protection.
2. On your Mac, check `psql --version`. Reuse the public hostname and CA from [Mac setup](database-migrations.md#production-setup-on-macos) steps 1–2. Readers need no migration credential. Verify the hostname against the cluster in the dashboard.
3. Save **only the new user's raw password** at the hidden prompt. Keep `-w` last. Repeat after rotating the password. Never put it in the command, repository, App Platform or an environment file.

```zsh
/usr/bin/security add-generic-password -U -T "" -s deeg.production.readonly -a deeg_readonly -w
```

4. Run `curl -4 https://api.ipify.org`. In **deeg-db → Network Access → Add Trusted Sources**, authorize just that IPv4 temporarily. Preserve the app and all existing rules. See [manual network access](database-migrations.md#manual-network-access).
5. Have the table owner run the grants below once per database. From Terminal, connect with the **deeg_migrator** password at the prompt.

```zsh
PGSSLMODE=verify-full PGSSLROOTCERT="$HOME/.config/deeg/production-ca.crt" \
  psql -X -W -v ON_ERROR_STOP=1 -h "$(cat "$HOME/.config/deeg/production-host")" \
  -p 25060 -d deeg -U deeg_migrator
```

Check `\conninfo` for the expected cluster, TLS, database and owner. In that psql session run these [column grants](https://www.postgresql.org/docs/18/sql-grant.html) after migrations.

```sql
BEGIN;
GRANT SELECT (created_at) ON public."user" TO deeg_readonly;
GRANT SELECT (created_at, status) ON public.scans TO deeg_readonly;
GRANT SELECT (title, artist_credit, created_at) ON public.albums TO deeg_readonly;
GRANT SELECT (created_at, provider, billing_mode, status) ON public.ai_usage TO deeg_readonly;
COMMIT;
```

Exit with `\q`. This assumes the usual database CONNECT and public schema USAGE privileges. If missing, have the database/schema owner grant only those privileges to the reader. For a new reader, leave role memberships empty. Avoid broad table and default grants that would expose authentication records, credentials or future private fields. Review new columns individually. [DigitalOcean privilege guidance](https://docs.digitalocean.com/products/databases/postgresql/how-to/modify-user-privileges/).

## Every session

1. From the trusted repo root run `pnpm db:prod:psql`. Approve the Keychain lookup on your Mac. The command displays your public IPv4 via ipify. If necessary add it as above and rerun after a connection timeout.
2. Check `\conninfo` and the **PROD** prompt. Verify the following on first use and after permission changes. Expect `deeg`, `deeg_readonly`, `on`, then all false. Stop and review permissions if anything differs.

```sql
SELECT current_database(), current_user, current_setting('transaction_read_only');
SELECT has_database_privilege(current_database(), 'CREATE') AS can_create_schema,
       has_schema_privilege('public', 'CREATE') AS can_create_table,
       has_column_privilege('public."user"', 'email', 'SELECT') AS can_read_email,
       has_any_column_privilege('public.session', 'SELECT') AS can_read_sessions,
       has_any_column_privilege('public.ai_credentials', 'SELECT') AS can_read_keys,
       EXISTS (
         SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
         AND (has_table_privilege(oid, 'DELETE, TRUNCATE')
           OR has_any_column_privilege(oid, 'INSERT, UPDATE'))
       ) AS can_write;
```

3. Query named columns. A wildcard may fail because the reader has limited column access.

```sql
SELECT count(*) FROM public."user";
SELECT status, count(*) FROM public.scans GROUP BY status;
SELECT title, artist_credit FROM public.albums ORDER BY created_at DESC LIMIT 10;
SELECT provider, status, count(*) FROM public.ai_usage
WHERE created_at >= now() - interval '24 hours' GROUP BY provider, status;
```

4. Exit with `\q`. Even after a failure, remove only the temporary IP you added. Keep the permanent app rule in place.

The command ignores inherited PostgreSQL connection settings, skips psql startup files, disables psql history, verifies the server hostname and CA, and sets a 30-second statement timeout. Read-only transactions are a default that a session can change. Database grants enforce access. A private [password file](https://www.postgresql.org/docs/18/libpq-pgpass.html) exists in a temporary `deeg-psql-*` directory during the session and is removed on normal exit or connection failure. A forced kill may leave it behind. Never share that file.
