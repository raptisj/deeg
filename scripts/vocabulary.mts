import { compare } from "./vocabulary-compare.mts";
import { diagnose } from "./vocabulary-diagnostics.mts";
import { printReport, scan } from "./insight-backfill.mts";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { z } from "zod";
import { confirmProduction, productionConnection, verifyProductionSession } from "./production-db.mjs";

const categories = ["genres", "moods", "characteristics", "instrumentation"] as const;
type Category = typeof categories[number];
const normal = (s: string) => s.normalize("NFC").trim().replace(/\s+/gu, " ").toLowerCase();
const text = z.string().min(1).max(80).regex(/^[^\p{Cc}]+$/u)
  .refine(s => s === s.normalize("NFC").trim().replace(/\s+/gu, " ") && normal(s).length <= 80);
const record = z.strictObject({
  sha256: z.string().regex(/^[0-9a-f]{64}$/), records: z.int().positive(),
});
const curatedFile = record.extend({ aliases: z.int().nonnegative() });
const manifest = z.strictObject({
  version: z.string().regex(/^(0|[1-9]\d{0,7})(\.(0|[1-9]\d{0,7})){2}$/),
  status: z.enum(["draft", "approved"]), created: z.iso.date(), sourceNotes: z.literal("SOURCES.md"),
  sources: z.strictObject({
    musicbrainz: z.strictObject({
      retrieved: z.iso.date(), catalogue: z.url(), coreExport: z.url(), license: z.literal("CC0-1.0"),
    }),
    "deeg-curated": z.strictObject({ licenseFile: z.literal("../../LICENSE") }),
  }),
  counts: z.strictObject({ canonical: z.int().positive(), aliases: z.int().nonnegative() }),
  files: z.strictObject({
    "genres.json": record, "genre-aliases.json": record,
    "moods.json": curatedFile, "characteristics.json": curatedFile, "instrumentation.json": curatedFile,
  }),
});
const genre = z.strictObject({
  id: z.uuid(), category: z.literal("genres"), label: text, active: z.boolean(),
  provenance: z.literal("musicbrainz"), disambiguation: text.optional(),
});
const curated = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/), label: text, active: z.boolean(),
  category: z.enum(["moods", "characteristics", "instrumentation"]),
  provenance: z.literal("deeg-curated"), family: text, aliases: z.array(text),
});
const genreAlias = z.strictObject({
  genreId: z.uuid(), alias: text, kind: z.enum(["name", "search-hint", "untyped", "curated"]),
  provenance: z.enum(["musicbrainz", "deeg-curated"]),
}).refine(a => (a.kind === "curated") === (a.provenance === "deeg-curated"));
const hash = (data: Buffer) => createHash("sha256").update(data).digest("hex");
class Failure extends Error {}

type Tag = { category: Category; key: string; label: string; name: string; provenance: string; active: boolean };
type Alias = Omit<Tag, "label" | "name"> & { alias: string; kind: string };

export function snapshot(dir = "src/vocabulary", shared = dir) {
  const raw = readFileSync(join(dir, "manifest.json"));
  const meta = manifest.parse(JSON.parse(raw.toString()));
  const tags: Tag[] = [];
  const aliases: Alias[] = [];
  const names = new Set<string>();
  const targets = new Map<string, boolean>();
  function reserve(category: Category, label: string) {
    const key = category + ":" + normal(label);
    if (names.has(key)) throw new Failure("Duplicate normalized label or alias in " + category);
    names.add(key);
  }
  function load(file: keyof typeof meta.files) {
    // Historical snapshots may reuse unchanged catalogue files by verified digest.
    const bytes = readFileSync(join(existsSync(join(dir, file)) ? dir : shared, file));
    const spec = meta.files[file];
    if (hash(bytes) !== spec.sha256) throw new Failure("Checksum mismatch in " + file);
    return z.array(z.unknown()).length(spec.records).parse(JSON.parse(bytes.toString()));
  }
  for (const category of categories) {
    const file = `${category}.json` as const;
    const before = aliases.length;
    for (const input of load(file)) {
      const row = category === "genres" ? genre.parse(input) : curated.parse(input);
      const { id: key, label, provenance, active } = row;
      const identity = category + ":" + key;
      if (row.category !== category || targets.has(identity)) throw new Failure("Invalid identity in " + file);
      targets.set(identity, active);
      reserve(category, label);
      tags.push({ category, key, label, name: normal(label), provenance, active });
      if ("aliases" in row) for (const alias of row.aliases) {
        reserve(category, alias);
        aliases.push({ category, key, alias: normal(alias), kind: "inline", provenance, active });
      }
    }
    if (file !== "genres.json" && aliases.length - before !== meta.files[file].aliases)
      throw new Failure("Alias count mismatch in " + file);
  }
  for (const input of load("genre-aliases.json")) {
    const { genreId: key, alias, kind, provenance } = genreAlias.parse(input);
    const active = targets.get("genres:" + key);
    if (active === undefined) throw new Failure("Unknown genre alias target");
    reserve("genres", alias);
    aliases.push({ category: "genres", key, alias: normal(alias), kind, provenance, active });
  }
  if (tags.length !== meta.counts.canonical || aliases.length !== meta.counts.aliases)
    throw new Failure("Manifest totals mismatch");
  return { tags, aliases, version: meta.version, status: meta.status, digest: hash(raw) };
}

export type Snapshot = ReturnType<typeof snapshot>;

// Return only dictionary identities and change counts. Never read free-form labels into the CLI.
// A legacy public alias such as "hip hop" can point to the existing "hip-hop" row.
// Reuse that ID only when the snapshot confirms the reverse spelling as an alias.
const tagPlan = `
  with incoming as (
    select * from jsonb_to_recordset($1::jsonb) as i(
      category tag_category, key text, name text, label text, provenance text, active boolean)
  ), spellings as (
    select * from jsonb_to_recordset($2::jsonb) as a(category tag_category, key text, alias text)
  ), matches as (
    select i.*, coalesce(managed.id, legacy.id, exact.id) target
    from incoming i
    left join tags managed on managed.category=i.category and managed.vocabulary_key=i.key
    left join tags exact on exact.category=i.category and exact.name=i.name
    left join tag_aliases old on old.category=i.category and old.alias=i.name
    left join tags legacy on legacy.id=old.tag_id and exists (
      select 1 from spellings s where s.category=i.category and s.key=i.key and s.alias=legacy.name
    )
  )
  select i.category, i.key, i.target, case
    when t.id is null then 'added'
    when t.vocabulary_key is null then 'adopted'
    when t.vocabulary_key<>i.key then 'conflict'
    when t.active and not i.active then 'retired'
    when (t.vocabulary_label,t.provenance,t.active) is distinct from (i.label,i.provenance,i.active) then 'updated'
    else 'unchanged' end action
  from matches i left join tags t on t.id=i.target
  union all
  select t.category,t.vocabulary_key,null::uuid,'retired' from tags t
  where t.active and not exists(select from incoming i where i.category=t.category and i.key=t.vocabulary_key)`;

const aliasPlan = `
  with incoming as (
    select * from jsonb_to_recordset($1::jsonb) as i(
      category tag_category, key text, alias text, kind text, provenance text, active boolean)
  )
  select case when a.alias is null then 'added'
    when i.alias is null or (a.active and not i.active) then 'retired'
    when (a.vocabulary_key,a.kind,a.provenance,a.active) is distinct from
         (i.key,i.kind,i.provenance,i.active) then 'updated'
    else 'unchanged' end action
  from incoming i full join vocabulary_aliases a using(category,alias)
  where i.alias is not null or a.active`;

type Change = { action: "added" | "updated" | "adopted" | "retired" | "unchanged" | "conflict" };
type Match = Change & { category: Category; key: string; target: string | null };

async function plan(db: pg.Client, data: Snapshot, report: boolean) {
  const aliases = JSON.stringify(data.aliases);
  const matches = (await db.query<Match>(tagPlan, [JSON.stringify(data.tags), aliases])).rows;
  const changes = (await db.query<Change>(aliasPlan, [aliases])).rows;
  const targets = new Map<string, string>();
  const used = new Set<string>();
  for (const { category, key, target } of matches) {
    if (!target) continue;
    if (used.has(target)) throw new Failure("Multiple vocabulary keys resolve to one existing tag");
    used.add(target);
    targets.set(category + ":" + key, target);
  }
  if (report) {
    const counts = (rows: Change[]) => {
      const result = { added: 0, adopted: 0, updated: 0, retired: 0, unchanged: 0, conflict: 0 };
      for (const row of rows) result[row.action]++;
      return result;
    };
    console.table({
      ...Object.fromEntries(categories.map(c => [c, counts(matches.filter(m => m.category === c))])),
      aliases: counts(changes),
    });
  }
  if (matches.some(m => m.action === "conflict")) throw new Failure("Name belongs to another stable identity");
  return { targets, changed: [...matches, ...changes].some(m => m.action !== "unchanged") };
}

async function apply(db: pg.Client, data: Snapshot, targets: Map<string, string>) {
  const tags = data.tags.map(t => ({ ...t, target: targets.get(t.category + ":" + t.key) }));
  // Keep the legacy name immutable even when the display label changes.
  await db.query(`
    with incoming as (
      select * from jsonb_to_recordset($1::jsonb) as i(
        category tag_category, key text, name text, label text, provenance text, active boolean, target uuid)
    ), updated as (
      update tags t set vocabulary_key=i.key, vocabulary_label=i.label, provenance=i.provenance, active=i.active
      from incoming i where t.id=i.target and
        (t.vocabulary_key,t.vocabulary_label,t.provenance,t.active) is distinct from (i.key,i.label,i.provenance,i.active)
    ), retired as (
      update tags t set active=false where t.active and not exists(select from incoming i where i.target=t.id)
    )
    insert into tags(category,name,vocabulary_key,vocabulary_label,provenance,active)
      select category,name,key,label,provenance,active from incoming where target is null
  `, [JSON.stringify(tags)]);
  await db.query(`
    with incoming as (
      select * from jsonb_to_recordset($1::jsonb) as i(
        category tag_category, key text, alias text, kind text, provenance text, active boolean)
    ), retired as (
      update vocabulary_aliases a set active=false where a.active and not exists(
        select from incoming i where i.category=a.category and i.alias=a.alias)
    )
    insert into vocabulary_aliases as a(category,alias,vocabulary_key,kind,provenance,active)
      select category,alias,key,kind,provenance,active from incoming
    on conflict (category,alias) do update set vocabulary_key=excluded.vocabulary_key,
      kind=excluded.kind, provenance=excluded.provenance, active=excluded.active
    where (a.vocabulary_key,a.kind,a.provenance,a.active) is distinct from
      (excluded.vocabulary_key,excluded.kind,excluded.provenance,excluded.active)
  `, [JSON.stringify(data.aliases)]);
  if ((await plan(db, data, false)).changed) throw new Failure("Post-seed verification failed");
}

export async function synchronize(db: pg.Client, data: Snapshot, write: boolean) {
  await db.query(write ? "BEGIN" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await db.query("SET LOCAL search_path = pg_catalog, public");
    await db.query("SET LOCAL statement_timeout = '30s'");
    if (write) {
      await db.query("SET LOCAL lock_timeout = '5s'");
      // Share the migration runner's lock. Serialize seeders before reading version history.
      await db.query("SELECT pg_advisory_xact_lock(1684366695)");
      await db.query("LOCK TABLE tags, tag_aliases, vocabulary_aliases, vocabulary_versions IN SHARE ROW EXCLUSIVE MODE");
    }
    const { rows } = await db.query(`
      select version, digest, string_to_array(version,'.')::int[] > string_to_array($1,'.')::int[] newer
      from vocabulary_versions order by string_to_array(version,'.')::int[] desc limit 1
    `, [data.version]);
    const current = rows[0];
    console.log("Current version:", current?.version ?? "none");
    if (current?.newer) throw new Failure("Database version is newer. Refusing downgrade");
    const same = current?.version === data.version;
    if (same && current.digest !== data.digest) throw new Failure("Version already applied with a different digest");
    const { targets, changed } = await plan(db, data, true);
    if (write && (changed || !same)) {
      if (changed) await apply(db, data, targets);
      if (!same) await db.query("INSERT INTO vocabulary_versions(version,digest) VALUES ($1,$2)", [data.version, data.digest]);
    }
    await db.query("COMMIT");
    console.log(!changed && same ? "Already synchronized." : write ? "Synchronization committed." : "Pending changes. Read only.");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

async function verifyDictionary(db: pg.Client, data: Snapshot) {
  const { rows } = await db.query(`
    select version, digest from vocabulary_versions
    order by string_to_array(version,'.')::int[] desc limit 1
  `);
  if (rows[0]?.version !== data.version || rows[0]?.digest !== data.digest ||
      (await plan(db, data, false)).changed)
    throw new Failure("Vocabulary mismatch. Check vocabulary status before continuing");
}

export function archivedSnapshot(version: string) {
  const safe = manifest.shape.version.parse(version);
  const archived = snapshot(join("src/vocabulary/history", safe), "src/vocabulary");
  if (archived.version !== safe) throw new Failure("Incorrect archived vocabulary version");
  return archived;
}

async function baseline(db: pg.Client, candidate: Snapshot) {
  const { rows } = await db.query(`
    select version from vocabulary_versions
    order by string_to_array(version,'.')::int[] desc limit 1
  `);
  if (!rows.length) throw new Failure("Comparison requires a seeded vocabulary");
  if (rows[0].version === candidate.version) return candidate;
  if (!existsSync(join("src/vocabulary/history", manifest.shape.version.parse(rows[0].version))))
    throw new Failure("No archived snapshot for the seeded version");
  return archivedSnapshot(rows[0].version);
}

async function diagnostics(db: pg.Client, data: Snapshot, comparing: boolean) {
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    await db.query("SET LOCAL search_path = pg_catalog, public");
    await db.query("SET LOCAL statement_timeout = '30s'");
    const current = comparing ? await baseline(db, data) : data;
    await verifyDictionary(db, current);
    const result = comparing ? await compare(db, current, data) : await diagnose(db, data);
    const marker = comparing ? "VOCABULARY COMPARISON" : "VOCABULARY REPORT";
    await db.query("COMMIT");
    console.log("BEGIN " + marker);
    console.log(JSON.stringify(result, null, 2));
    console.log("END " + marker);
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}

// A dedicated CLI session holds this lock across the short batch transactions.
// Synchronization and migrations use the same key. No lock is held at the prompt.
export async function backfill(db: pg.Client, data: Snapshot, write: boolean) {
  const locked = await db.query("SELECT pg_try_advisory_lock(1684366695) acquired");
  if (!locked.rows[0].acquired) throw new Failure("Migration, seed or backfill already running");
  try {
    await db.query("SET search_path = pg_catalog, public");
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await verifyDictionary(db, data);
    await db.query("COMMIT");
    const result = await scan(db, data, write);
    printReport(result);
    if (write) {
      // Retry skipped revisions once, then verify every projection against current input.
      if (result.skipped) {
        console.log("Retrying concurrent changes");
        printReport(await scan(db, data, true));
      }
      const check = await scan(db, data, false);
      console.log("Verification", { records: check.records, pending: check.pending, invalid: check.invalid });
      if (check.pending || check.invalid) throw new Failure("Incomplete. Review invalid rows or retry concurrent edits");
    } else if (result.invalid) throw new Failure("Invalid tag arrays require review");
    return result;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    await db.query("SELECT pg_advisory_unlock(1684366695)");
  }
}

export function localTarget(value: string | undefined) {
  const url = new URL(z.string().parse(value));
  const database = url.pathname.slice(1);
  if (!["postgresql:", "postgres:"].includes(url.protocol) || url.host !== "127.0.0.1:5433"
    || url.search || url.hash || url.username !== "deeg" || !url.password
    || !/^(deeg|deeg_test_[0-9a-f]{20})$/.test(database))
    throw new Failure("Use the local Compose URL on 127.0.0.1:5433 without connection options");
  return { host: "127.0.0.1", port: 5433, database, user: "deeg", password: decodeURIComponent(url.password),
    ssl: false, connectionTimeoutMillis: 10000 };
}

export function options(args: string[]) {
  const [command, flag] = z.tuple([
    z.enum(["validate", "status", "seed", "production-status", "production-seed", "backfill", "production-backfill",
      "diagnose", "production-diagnose", "compare", "production-compare"]),
  ]).rest(z.literal("--dry-run")).parse(args);
  const seed = command === "seed" || command === "production-seed";
  const mapping = command === "backfill" || command === "production-backfill";
  if (args.length > 2 || (flag && !seed && !mapping)) throw new Failure("Only seed or backfill accepts --dry-run");
  return { comparing: command === "compare" || command === "production-compare",
    diagnose: command === "diagnose" || command === "production-diagnose",
    validate: command === "validate", production: command.startsWith("production-"), write: (seed || mapping) && !flag, mapping };
}

let stage = "checking arguments";
async function main() {
  const { validate, production, write, mapping, comparing, diagnose: diagnostic } = options(process.argv.slice(2));
  const operation = mapping ? backfill : synchronize;
  const action = mapping ? "backfill" : "seed";
  stage = "validating vocabulary files";
  const data = snapshot();
  console.log(`Target ${data.version} (${data.status}): ${data.tags.length} tags, ${data.aliases.length} aliases. SHA-256 ${data.digest}`);
  if (validate) return;
  stage = "loading database configuration";
  if (!production && existsSync(".env.local")) process.loadEnvFile(".env.local");
  const target = production ? productionConnection() : localTarget(process.env.DATABASE_URL);
  console.log(production ? "PRODUCTION" : "LOCAL", target.database, write ? action.toUpperCase() : "READ ONLY");
  const db = new pg.Client(target);
  db.on("error", () => { console.error("Database connection lost."); process.exitCode = 1; });
  try {
    stage = "connecting and verifying the target";
    await db.connect();
    if (production) {
      verifyProductionSession((await db.query("SELECT current_database() AS db, current_user AS role")).rows[0]);
      if (write) {
        stage = "previewing production changes";
        await operation(db, data, false);
        stage = "confirming production " + action;
        if (!await confirmProduction(action + " deeg " + data.version)) throw new Failure("Production operation cancelled");
        if (snapshot().digest !== data.digest) throw new Failure("Snapshot changed during confirmation");
      }
    }
    if (diagnostic || comparing) {
      stage = "diagnosing interpretations (check migration 0013)";
      await diagnostics(db, data, comparing);
      return;
    }
    stage = mapping ? "mapping interpretations (check migration 0013)" : "comparing or applying the vocabulary (check migration 0012)";
    await operation(db, data, write);
  } finally {
    await db.end();
  }
}

if (import.meta.main) {
  main().catch(error => {
    const code = error instanceof Failure ? error.message :
      typeof error.code === "string" && /^[A-Z0-9]{5}$/.test(error.code) ? error.code : "check inputs";
    console.error(`Vocabulary failed while ${stage} (${code}).`);
    process.exitCode = 1;
  });
}
