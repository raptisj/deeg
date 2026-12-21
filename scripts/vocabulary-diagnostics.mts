import { isDeepStrictEqual } from "node:util";
import type pg from "pg";
import { fields, normalize, page, project, report, resolver, type Field } from "./insight-backfill.mts";
import type { Snapshot } from "./vocabulary.mjs";

// Hypotheses for review only. Never feed diagnostic suggestions into the resolver.
const probes: Partial<Record<Field, Record<string, string>>> = {
  moods: {
    wistfulness: "Wistful", nostalgia: "Nostalgic", melancholia: "Melancholic", energy: "Energetic",
    serenity: "Peaceful", euphoria: "Euphoric", calm: "Peaceful", tranquil: "Peaceful",
    hauntingly: "Haunting", moody: "Brooding", dreamlike: "Dreamy", suspense: "Suspenseful",
    introspection: "Introspective", contemplative: "Reflective", broodingly: "Brooding",
    joy: "Joyful", playfulness: "Playful", hypnotizing: "Hypnotic", warmth: "Warm",
    mystery: "Mysterious", darkness: "Dark", romanticism: "Romantic", aggression: "Aggressive",
    tension: "Tense", anxiousness: "Anxious", anxiety: "Anxious", restlessness: "Restless",
  },
  characteristics: {
    "driving rhythms": "Driving rhythm", "layered production": "Layered",
    "heavy use of reverb": "Heavy reverb", "atmospheric soundscapes": "Atmospheric",
    "prominent basslines": "Bass-driven", "rhythmic drive": "Driving rhythm",
    "minimalism": "Minimalist", "improvisation": "Improvisational", "repetition": "Repetitive",
    "orchestration": "Orchestral", "sampling": "Sample-based", "reverb drenched": "Heavy reverb",
    "vocal layering": "Layered vocals", "harmonized vocals": "Vocal harmonies",
  },
};

const compact = (s: string) => s.replace(/[\s\p{Pd}]/gu, "");
const category = (f: Field) => f === "subgenres" ? "genres" : f;
type Suggestion = { reason: string; label?: string };

function candidates(data: Snapshot) {
  const labels = new Map<string, string>();
  const identities = new Map<string, string>();
  const variants = new Map<string, string | null>();
  const others = new Map<string, Set<string>>();
  for (const t of data.tags) if (t.active) {
    identities.set(t.category + ":" + t.key, t.label);
    labels.set(t.category + ":" + t.name, t.label);
    const variant = t.category + ":" + compact(t.name);
    variants.set(variant, variants.has(variant) ? null : t.label);
    const categories = others.get(t.name) ?? new Set<string>();
    categories.add(t.category);
    others.set(t.name, categories);
  }
  return (field: Field, term: string, withheld?: string): Suggestion => {
    const prefix = category(field) + ":";
    if (withheld !== undefined) return { reason: "withheld", label: identities.get(prefix + withheld) };
    const variant = variants.get(prefix + compact(term));
    if (variant === null) return { reason: "multiple" };
    if (variant) return { reason: "spacing", label: variant };
    const probe = probes[field];
    if (probe && Object.hasOwn(probe, term)) {
      const label = labels.get(prefix + normalize(probe[term]));
      if (label) return { reason: "probe", label };
    }
    const other = others.get(term);
    if (other && !other.has(category(field))) return { reason: "otherCategory" };
    const words = term.split(/[\s,;/+&]+/u).filter(Boolean);
    const hits = new Set<string>();
    for (let i = 0; i < words.length; i++) {
      for (let size = Math.min(4, words.length - i); size > 0; size--) {
        const part = words.slice(i, i + size).join(" ");
        if (part.length < 4 || part === term) continue;
        const label = labels.get(prefix + part);
        if (label) {
          hits.add(label);
          i += size - 1;
          break;
        }
      }
    }
    if (hits.size === 1) return { reason: "phrase", label: [...hits][0] };
    return { reason: hits.size > 1 ? "multiple" : "noCandidate" };
  };
}

function fieldStats() {
  return {
    nonempty: 0, emptied: 0, problems: new Map<string, { occurrences: number; records: number; withheld?: string }>(),
  };
}
function sourceStats() {
  return {
    genres: fieldStats(), subgenres: fieldStats(), moods: fieldStats(),
    characteristics: fieldStats(), instrumentation: fieldStats(),
  };
}

export function collector(data: Snapshot) {
  const resolve = resolver(data);
  const suggest = candidates(data);
  const totals = report();
  const stats = { ai: sourceStats(), personal: sourceStats() };
  const drums = { ai: 0, personal: 0 };
  let personalVersions = 0;

  function visit(row: pg.QueryResultRow) {
    totals.records++;
    const values = project(row, resolve, totals, (source, field, terms, retained) => {
      const s = stats[source][field];
      if (terms.length) {
        s.nonempty++;
        if (!retained) s.emptied++;
      }
      const seen = new Set<string>();
      for (const value of terms) {
        const term = normalize(value);
        const match = resolve(field, term);
        if (field === "instrumentation" && term === "drums" && match?.key === "drum-kit") drums[source]++;
        if (match && match.kind !== "ambiguous") continue;
        const problem = s.problems.get(term) ?? { occurrences: 0, records: 0, withheld: match?.key };
        problem.occurrences++;
        if (!seen.has(term)) problem.records++;
        seen.add(term);
        s.problems.set(term, problem);
      }
    });
    if (!values) return;
    if (values.personal) personalVersions++;
    if (!isDeepStrictEqual(row.stored, { ...values, version: data.version })) totals.pending++;
  }

  // Never serialize the problem maps, source labels, stable hashes or record IDs.
  function summarize(source: "ai" | "personal", field: Field) {
    const { nonempty, emptied, problems } = stats[source][field];
    const counts = totals[source][field];
    const matched = counts.exact + counts.alias;
    const input = matched + counts.unmatched + counts.ambiguous;
    const reasons: Record<string, number> = {};
    const targets = new Map<string, number>();
    let recurring = 0;
    for (const [term, p] of problems) {
      if (p.records >= 2) recurring++;
      const { reason, label } = suggest(field, term, p.withheld);
      reasons[reason] = (reasons[reason] ?? 0) + p.occurrences;
      if (label && source === "ai") {
        const target = reason + " → " + label;
        targets.set(target, (targets.get(target) ?? 0) + p.occurrences);
      }
    }
    const top = [...targets].sort(([a,x],[b,y]) => y - x || a.localeCompare(b)).slice(0, 15);
    return { input, matched, ...counts, nonempty, emptied, distinctProblems: problems.size, recurring,
      reasons, ...(top.length ? { suggestions: Object.fromEntries(top) } : {}) };
  }
  function result() {
    const { records, pending, invalid } = totals;
    return {
      vocabulary: data.version, records, invalid, personalVersions, pending, drums,
      ai: Object.fromEntries(fields.map(f => [f, summarize("ai", f)])),
      personal: Object.fromEntries(fields.map(f => [f, summarize("personal", f)])),
    };
  }
  return { visit, result };
}

export async function diagnose(db: pg.Client, data: Snapshot) {
  const audit = collector(data);
  let cursor: string | null = null;
  for (;;) {
    const batch: pg.QueryResult = await db.query(page, [cursor]);
    for (const row of batch.rows) audit.visit(row);
    if (batch.rows.length < 100) return audit.result();
    cursor = batch.rows.at(-1).id;
  }
}
