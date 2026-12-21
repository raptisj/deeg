import { isDeepStrictEqual } from "node:util";
import type pg from "pg";
import { fields, page, project, report, resolver, type Field } from "./insight-backfill.mts";
import type { Snapshot } from "./vocabulary.mjs";

type Counts = ReturnType<typeof report>["ai"]["genres"];
function rate(matched: number, input: number) {
  return input ? Math.round(1000 * matched / input) / 10 : null;
}

function difference(before: Counts, after: Counts) {
  const matched = before.exact + before.alias;
  const next = after.exact + after.alias;
  const input = matched + before.ambiguous + before.unmatched;
  return {
    input, current: { matched, percent: rate(matched, input), ...before },
    candidate: { matched: next, percent: rate(next, input), ...after },
    deltaPoints: rate(next - matched, input), deltaRetained: after.retained - before.retained,
  };
}

function outcomes() {
  return { changedSections: 0, recoveredSections: 0, emptiedSections: 0, lostKeys: 0 };
}

// Reproject the same raw sections with the same resolver policy on both sides.
// Stored projections may be stale or may have been produced before an alias approval.
export function comparison(current: Snapshot, candidate: Snapshot) {
  const oldResolver = resolver(current);
  const newResolver = resolver(candidate);
  const before = report(), after = report();
  const changes = {
    ai: { genres: outcomes(), subgenres: outcomes(), moods: outcomes(), characteristics: outcomes(), instrumentation: outcomes() },
    personal: { genres: outcomes(), subgenres: outcomes(), moods: outcomes(), characteristics: outcomes(), instrumentation: outcomes() },
  };
  let records = 0, personalVersions = 0, changedRecords = 0;
  function visit(row: unknown) {
    records++;
    const old = project(row, oldResolver, before);
    const next = project(row, newResolver, after);
    if (!old || !next) return;
    if (old.personal) personalVersions++;
    if (!isDeepStrictEqual(old, next)) changedRecords++;
    for (const source of ["ai", "personal"] as const) {
      const left = old[source], right = next[source];
      if (!left || !right) continue;
      for (const field of fields) {
        const a = left[field], b = right[field], stats = changes[source][field];
        if (!isDeepStrictEqual(a, b)) stats.changedSections++;
        if (!a.length && b.length) stats.recoveredSections++;
        if (a.length && !b.length) stats.emptiedSections++;
        stats.lostKeys += a.filter(key => !b.includes(key)).length;
      }
    }
  }

  function summarize(source: "ai" | "personal") {
    function sum(rows: Record<Field, Counts>) {
      const counts = report().ai.genres;
      for (const field of fields) {
        for (const key of Object.keys(counts) as (keyof Counts)[]) counts[key] += rows[field][key];
      }
      return counts;
    }
    return {
      total: difference(sum(before[source]), sum(after[source])),
      fields: Object.fromEntries(fields.map(f => [f, {
        ...difference(before[source][f], after[source][f]), ...changes[source][f],
      }])),
    };
  }
  function result() {
    return {
      current: current.version, candidate: candidate.version, records, invalid: before.invalid,
      personalVersions, changedRecords, ai: summarize("ai"), personal: summarize("personal"),
    };
  }
  return { visit, result };
}

export async function compare(db: pg.Client, current: Snapshot, candidate: Snapshot) {
  const audit = comparison(current, candidate);
  let cursor: string | null = null;
  for (;;) {
    const batch: pg.QueryResult = await db.query(page, [cursor]);
    for (const row of batch.rows) audit.visit(row);
    if (batch.rows.length < 100) return audit.result();
    cursor = batch.rows.at(-1).id;
  }
}
