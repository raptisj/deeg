import { resolver, normalize } from "../src/lib/vocabulary-match.mts";
export { normalize, resolver };
import { isDeepStrictEqual } from "node:util";
import type pg from "pg";
import { z } from "zod";
import type { Snapshot } from "./vocabulary.mjs";

export const fields = ["genres", "subgenres", "moods", "characteristics", "instrumentation"] as const;
export type Field = typeof fields[number];
type Projection = Record<Field, string[]>;
const section = z.array(z.string().trim().min(1).max(80)).max(12);
const tags = z.object({
  genres: section, subgenres: section, moods: section, characteristics: section, instrumentation: section,
});
const input = z.object({ id: z.uuid(), revision: z.uuid(), ai: tags, personal: tags.nullable() });
function counters() {
  return { exact: 0, alias: 0, ambiguous: 0, unmatched: 0, duplicates: 0, overflow: 0, retained: 0 };
}
function sourceCounts() {
  return { genres: counters(), subgenres: counters(), moods: counters(),
    characteristics: counters(), instrumentation: counters() };
}
export function report() {
  return {
    records: 0, pending: 0, invalid: 0, skipped: 0, written: 0,
    overrides: { none: 0, changed: 0, cleared: 0, review: 0 },
    ai: sourceCounts(), personal: sourceCounts(),
  };
}
type Report = ReturnType<typeof report>;

type Observer = (source: "ai" | "personal", field: Field, values: string[], retained: number) => void;

export function project(raw: unknown, resolve: ReturnType<typeof resolver>, totals: Report, observe?: Observer) {
  const row = input.safeParse(raw);
  if (!row.success) { totals.invalid++; return null; }
  const { id, revision, ai, personal } = row.data;
  function map(source: Projection, origin: "ai" | "personal") {
    const output = {} as Projection;
    const comparison: string[][] = [];
    let uncertain = false;
    for (const field of fields) {
      const counts = totals[origin][field];
      const keys = new Set<string>();
      const all = new Set<string>();
      const genre = field === "genres" || field === "subgenres";
      for (const value of source[field]) {
        const match = resolve(field, value);
        counts[match?.kind ?? "unmatched"]++;
        if (!match || match.kind === "ambiguous") {
          if (genre) uncertain = true;
          all.add("raw:" + normalize(value));
          continue;
        }
        all.add("key:" + match.key);
        if (keys.has(match.key)) counts.duplicates++;
        keys.add(match.key);
      }
      if (genre) comparison.push([...all].sort());
      output[field] = [...keys].slice(0, 5);
      observe?.(origin, field, source[field], output[field].length);
      counts.retained += output[field].length;
      counts.overflow += keys.size - output[field].length;
    }
    return { output, comparison, uncertain };
  }
  const original = map(ai, "ai");
  const edit = personal && map(personal, "personal");
  const override = !edit || isDeepStrictEqual(original.comparison, edit.comparison) ? "none"
    : edit.comparison.every(group => !group.length) ? "cleared"
    : original.uncertain || edit.uncertain ? "review" : "changed";
  totals.overrides[override]++;
  return { insight_id: id, revision, ai: original.output, personal: edit?.output ?? null, genre_override: override };
}

// Only retrieve tag arrays. Summaries, context, account identifiers and provider settings stay in PostgreSQL.
export const page = `
  select i.id,i.revision,
    jsonb_build_object('genres',i.genres,'subgenres',i.subgenres,'moods',i.moods,
      'characteristics',i.characteristics,'instrumentation',i.instrumentation) ai,
    case when i.personal is not null then jsonb_build_object(
      'genres',i.personal->'genres','subgenres',i.personal->'subgenres','moods',i.personal->'moods',
      'characteristics',i.personal->'characteristics','instrumentation',i.personal->'instrumentation') end personal,
    to_jsonb(v) stored
  from album_insights i left join insight_vocabulary v on v.insight_id=i.id
  where i.user_id is not null and ($1::uuid is null or i.id>$1)
  order by i.id limit 100`;

const upsert = `
  insert into insight_vocabulary(insight_id,revision,version,ai,personal,genre_override)
  select b.insight_id,b.revision,b.version,b.ai,b.personal,b.genre_override
  from jsonb_to_recordset($1::jsonb) b(insight_id uuid,revision uuid,version text,ai jsonb,personal jsonb,genre_override text)
  join album_insights i on i.id=b.insight_id and i.revision=b.revision and i.user_id is not null
  on conflict (insight_id) do update set revision=excluded.revision,version=excluded.version,
    ai=excluded.ai,personal=excluded.personal,genre_override=excluded.genre_override
  returning *`;

export function printReport(totals: Report) {
  const { ai, personal, overrides, ...summary } = totals;
  console.log("Interpretations", summary);
  console.log("Genre overrides", overrides);
  console.log("AI");
  console.table(ai);
  console.log("Personal");
  console.table(personal);
}

export async function scan(db: pg.Client, data: Snapshot, write: boolean) {
  const resolve = resolver(data);
  const totals = report();
  let cursor: string | null = null;
  try {
    for (;;) {
      await db.query(write ? "BEGIN" : "BEGIN READ ONLY");
      await db.query("SET LOCAL statement_timeout = '30s'");
      const result: pg.QueryResult = await db.query(page, [cursor]);
      const rows = result.rows;
      totals.records += rows.length;
      const changes = [];
      for (const row of rows) {
        const values = project(row, resolve, totals);
        if (!values) continue;
        const next = { ...values, version: data.version };
        if (!isDeepStrictEqual(row.stored, next)) changes.push(next);
      }
      totals.pending += changes.length;
      if (write && changes.length) {
        // Skip in-flight revisions without waiting on the editor. Recheck revision
        // after acquiring the lock, then hold it until the projection commits.
        const locked = await db.query(`select id,revision from album_insights
          where id=any($1::uuid[]) and user_id is not null order by id for update skip locked`,
        [changes.map(c => c.insight_id)]);
        const revisions = new Map(locked.rows.map(r => [r.id, r.revision]));
        const safe = changes.filter(c => revisions.get(c.insight_id) === c.revision);
        totals.skipped += changes.length - safe.length;
        if (safe.length) {
          const saved = await db.query(upsert, [JSON.stringify(safe)]);
          const byId = new Map(saved.rows.map(r => [r.insight_id, r]));
          if (safe.some(c => !isDeepStrictEqual(c, byId.get(c.insight_id)))) throw new Error("Write mismatch");
          totals.written += safe.length;
        }
      }
      await db.query("COMMIT");
      if (rows.length < 100) break;
      cursor = rows.at(-1).id;
    }
    return totals;
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
}
