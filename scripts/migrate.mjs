import { printPublicIPv4, confirmProduction, productionConnection, productionHost, verifyProductionSession } from "./production-db.mjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { readMigrationFiles } from "drizzle-orm/migrator";
import pg from "pg";
import { z } from "zod";

const config = { migrationsFolder: "drizzle" };
let stage = "validating DATABASE_URL";

function connection() {
  const remote = process.env.MIGRATION_ALLOW_REMOTE === "true";
  if (!remote && existsSync(".env.local")) process.loadEnvFile(".env.local");
  const url = new URL(z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }).parse(process.env.DATABASE_URL));
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if (productionHost.safeParse(url.hostname).success) {
    stage = "checking target (use the production Keychain commands for deeg-db)";
    throw new Error();
  }
  if (!local && !remote) {
    stage = "remote target blocked (requires MIGRATION_ALLOW_REMOTE=true)";
    throw new Error();
  }
  // Don't let connection-string options override the host or TLS configuration.
  if (!url.username || !url.password || url.pathname.length < 2 || url.hash ||
      [...url.searchParams.keys()].some(key => key !== "sslmode")) throw new Error();
  const tls = remote || !local || url.searchParams.has("sslmode");
  return {
    host: url.hostname === "[::1]" ? "::1" : url.hostname,
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ssl: tls ? { rejectUnauthorized: true, ca: process.env.DATABASE_CA_CERT || undefined } : false,
    connectionTimeoutMillis: 15000,
  };
}

function history() {
  const { entries } = z.object({
    entries: z.array(z.object({
      idx: z.int(), when: z.int().positive(), tag: z.string().regex(/^[\w-]+$/),
    })).nonempty(),
  }).parse(JSON.parse(readFileSync("drizzle/meta/_journal.json", "utf8")));
  const files = new Set(readdirSync("drizzle").filter(name => name.endsWith(".sql")));
  for (const [i, entry] of entries.entries()) {
    if (entry.idx !== i || (i && entry.when <= entries[i - 1].when) ||
        !files.delete(entry.tag + ".sql")) throw new Error();
  }
  if (files.size) throw new Error();
  const migrations = readMigrationFiles(config);
  return entries.map(({ tag, when }, i) => ({ tag, when, hash: migrations[i].hash }));
}

async function run() {
  const args = process.argv.slice(2);
  const production = args[0] === "--production";
  if (production) args.shift();
  const status = args[0] === "--status";
  if (args.length !== (status ? 1 : 0)) {
    stage = "checking migration arguments";
    throw new Error();
  }
  if (production && status) printPublicIPv4();
  if (production) stage = "loading macOS production host, CA and Keychain password (see docs/guides/database-migrations.md)";
  const target = production ? productionConnection() : connection();
  if (production) console.log(`PRODUCTION: ${target.host}:${target.port}/${target.database} as ${target.user}`);
  stage = "checking migration files and journal order";
  const files = history();
  const client = new pg.Client(target);
  client.on("error", () => {
    console.error("Migration connection lost.");
    process.exitCode = 1;
  });
  stage = "connecting to PostgreSQL";
  await client.connect();
  try {
    if (production) {
      stage = "verifying production database and role";
      const result = await client.query("SELECT current_database() AS db, current_user AS role");
      verifyProductionSession(result.rows[0]);
    }
    if (status) {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    } else {
      stage = "waiting for migration lock";
      console.log("Waiting for migration lock.");
      await client.query("SET lock_timeout = '60s'");
      await client.query("SELECT pg_advisory_lock(1684366695)");
      await client.query("SET lock_timeout = '5s'");
    }
    stage = "reading Drizzle history";
    const table = await client.query("SELECT to_regclass('drizzle.__drizzle_migrations') AS name");
    const applied = table.rows[0].name
      ? (await client.query("SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY id")).rows
      : [];
    stage = "matching applied timestamps and checksums to this release";
    for (const [i, row] of applied.entries()) {
      if (files[i]?.when !== Number(row.created_at) || files[i].hash !== row.hash) throw new Error();
    }
    const pending = files.slice(applied.length);
    console.log(`${applied.length} applied, ${pending.length} pending.`);
    for (const file of pending) console.log("Pending:", file.tag);
    if (status) await client.query("COMMIT");
    else if (pending.length) {
      if (production) {
        stage = "awaiting explicit production confirmation (cancelled or timed out)";
        if (!await confirmProduction()) throw new Error();
        stage = "checking for changed migration files after confirmation";
        if (JSON.stringify(history()) !== JSON.stringify(files)) throw new Error();
      }
      stage = "applying pending migrations";
      await migrate(drizzle(client), config);
      console.log("Migrations committed.");
    }
  } finally {
    // Closing this dedicated session releases the advisory lock even on failure.
    await client.end();
  }
}

try {
  await run();
} catch (error) {
  const code = error.cause?.code ?? error.code;
  const detail = typeof code === "string" && /^[A-Z0-9]{5}$/.test(code) ? ` (${code})` : "";
  console.error(`Migration failed while ${stage}${detail}.`);
  process.exitCode = 1;
}
