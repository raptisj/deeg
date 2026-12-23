import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { verifyPassword } from "better-auth/crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { z } from "zod";
import { account, user } from "../src/db/schema/auth.ts";
import { albumInsights, albums, libraryItems, scans, shops, userSettings, vocabularyVersions } from "../src/db/schema/app.ts";
import { enrichmentVersion } from "../src/server/ai/providers.ts";
import { createAuth } from "../src/server/create-auth.ts";
import { branches, records, visits } from "./dev-catalog.mts";

const accounts = [
  { email: "digger@example.invalid", name: "Alex Digger", key: "DIGGER_PASSWORD" },
  { email: "empty@example.invalid", name: "Sam Newcomer", key: "EMPTY_PASSWORD" },
] as const;
const file = ".env.seed-dev";
const secret = () => randomBytes(24).toString("hex");
const password = z.string().regex(/^[0-9a-f]{48}$/);

function credentials() {
  if (!existsSync(file)) {
    writeFileSync(file, accounts.map(a => a.key + "=" + secret() + "\n").join(""), { flag: "wx", mode: 0o600 });
  }
  const stat = lstatSync(file);
  if (!stat.isFile() || (stat.mode & 0o077)) throw new Error("Unsafe credential file");
  return z.strictObject({ DIGGER_PASSWORD: password, EMPTY_PASSWORD: password })
    .parse(parseEnv(readFileSync(file, "utf8")));
}

// Never pass an arbitrary URL or its connection options to pg.
export function localTarget(env: NodeJS.ProcessEnv) {
  const match = /^postgres(?:ql)?:\/\/deeg:([^@/?#]+)@127\.0\.0\.1:5433\/(deeg|deeg_test_[0-9a-f]{20})$/.exec(env.DATABASE_URL ?? "");
  if (!match || !["development", "test", undefined].includes(env.NODE_ENV) ||
      env.MIGRATION_ALLOW_REMOTE === "true" || env.DATABASE_CA_CERT ||
      decodeURIComponent(match[1]) !== env.POSTGRES_PASSWORD) {
    throw new Error("Expected local Compose database");
  }
  return { host: "127.0.0.1", port: 5433, user: "deeg", database: match[2],
    password: env.POSTGRES_PASSWORD, ssl: false, connectionTimeoutMillis: 5000 };
}

async function populate(db: NodePgDatabase, userId: string) {
  const provider = process.env.GEMINI_MODEL ? "gemini" : "openai";
  const model = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/)
    .parse(process.env[provider === "gemini" ? "GEMINI_MODEL" : "OPENAI_MODEL"] || "dev-sample");
  // A missing interpretation must never spend hosted credits by default.
  await db.insert(userSettings).values({ userId, preferredProvider: provider, billingMode: "byok" });
  const now = Date.now();
  const ids: string[] = [];
  for (const { album, note } of records) {
    const { musicbrainzId: mbid, title, artist, firstReleaseDate } = album;
    await db.insert(albums).values({
      musicbrainzReleaseGroupId: mbid, title, artistCredit: artist, firstReleaseDate,
      fetchedAt: new Date(0), metadata: {},
      provenance: { source: "musicbrainz", entity: "release-group", url: "https://musicbrainz.org/release-group/" + mbid },
    }).onConflictDoNothing();
    const [row] = await db.select({ id: albums.id }).from(albums).where(eq(albums.musicbrainzReleaseGroupId, mbid));
    ids.push(row.id);
    if (note) await db.insert(albumInsights).values({
      userId, albumId: row.id, provider, model, promptVersion: enrichmentVersion, ...note,
    });
  }
  const shopIds: string[] = [];
  for (const [index, branch] of branches.entries()) {
    const id = "deed0000-0000-4000-8000-" + String(index + 1).padStart(12, "0");
    await db.insert(shops).values({ ...branch, id, city: "Athens", country: "GR" }).onConflictDoNothing();
    const [existing] = await db.select().from(shops).where(eq(shops.id, id));
    if (existing?.slug !== branch.slug) throw new Error("Shop collision");
    shopIds.push(id);
  }

  const history = visits.flatMap(({ shop, picks }, visit) => picks.map((pick, position) => {
    const time = new Date(now - (visits.length - 1 - visit) * 3 * 86400000 - (picks.length - position) * 180000);
    return { userId, albumId: ids[pick], shopId: shop === null ? null : shopIds[shop],
      idempotencyKey: `dev-${visit}-${position}`, status: "completed" as const,
      createdAt: time, updatedAt: time, scannedAt: time, capturedAt: time };
  }));
  await db.insert(scans).values(history);
  await db.insert(libraryItems).values(history.slice(0, 13).map(({ albumId, scannedAt }, i) => ({
    userId, albumId, status: i < 8 ? "want" as const : "have" as const, savedAt: scannedAt, updatedAt: scannedAt,
  })));
}

let stage = "checking the local database target";
async function seed() {
  const target = localTarget(process.env);
  const pool = new pg.Pool(target);
  const client = await pool.connect();
  try {
    await drizzle(client).transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('deeg:seed-dev'))`);
      const result = await tx.execute(sql`select current_database() as db, current_user as role, inet_server_port() as port`);
      const server = result.rows[0];
      if (server.db !== target.database || server.role !== "deeg" || server.port !== 5432) throw new Error();
      stage = "checking migrations and vocabulary (run pnpm db:migrate and pnpm vocabulary:seed first)";
      if (!await tx.$count(vocabularyVersions)) throw new Error();
      stage = "checking existing demo accounts and private .env.seed-dev credentials";
      const existing = await tx.select({ email: user.email, hash: account.password }).from(user)
        .leftJoin(account, and(eq(account.userId, user.id), eq(account.providerId, "credential")))
        .where(inArray(user.email, accounts.map(a => a.email)));
      if (existing.length && !existsSync(file)) throw new Error();
      const passwords = credentials();
      if (existing.length) {
        for (const a of accounts) {
          const hash = existing.find(row => row.email === a.email)?.hash;
          if (!hash || !await verifyPassword({ hash, password: passwords[a.key] })) throw new Error();
        }
        return;
      }

      stage = "registering demo accounts";
      // Use the application's Better Auth adapter on the same transaction. Capture mail in memory.
      let link = "";
      const auth = createAuth(client, {
        BETTER_AUTH_URL: "http://localhost:3000", BETTER_AUTH_SECRET: secret(),
        DATABASE_URL: process.env.DATABASE_URL!, skipEmailVerification: false,
      }, async (_, __, url) => { link = url; });
      for (const { email, name, key } of accounts) {
        link = "";
        const signup = await auth.api.signUpEmail({ body: { email, name, password: passwords[key], callbackURL: "/sign-in" } });
        if (!link || (await auth.handler(new Request(link))).status !== 302) throw new Error();
        if (key === "DIGGER_PASSWORD") {
          stage = "creating sample discoveries";
          await populate(tx, signup.user.id);
          stage = "registering the empty account";
        }
      }
    });
  } finally {
    client.release();
    await pool.end();
  }
}

if (import.meta.main) {
  seed().then(() => console.log("Demo accounts ready: digger@example.invalid and empty@example.invalid. Passwords in .env.seed-dev."))
    .catch(() => {
      console.error("Development seed stopped while " + stage + ".");
      process.exitCode = 1;
    });
}
