import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { z } from "zod";
import { snapshot } from "../scripts/vocabulary.mjs";
import { insights, categoryOf, tagLimit, type TagField } from "../src/lib/insights";
import { resolver } from "../src/lib/vocabulary-match.mts";
import { combine, type Evidence } from "../src/server/similarity/connections";
import { cutoff, rank } from "../src/server/similarity/rank";
import { compare, prepare, type Profile } from "../src/server/similarity/score";
import { calibration, validation } from "./similarity-examples";

const data = snapshot();
const resolve = resolver(data);
const labels = new Map(data.tags.map(t => [t.category + ":" + t.key, t.label]));
const tags = insights.omit({ summary: true, context: true }).partial();
const album = z.strictObject({
  artist: z.string().max(80).default(""), year: z.string().regex(/^\d{4}$/).nullable().default(null),
  openai: tags, gemini: tags,
});
const library = z.strictObject({
  target: album,
  candidates: z.array(album.extend({ relevant: z.boolean(), work: z.boolean().default(false) })).min(1).max(500),
});
type Library = z.infer<typeof library>;
type Provider = "openai" | "gemini";
type Mode = "legacy" | "normalized" | "capped";
const uuid = (n: number) => "00000000-0000-4000-8000-" + n.toString().padStart(12, "0");

function profile(row: Library["target"], provider: Provider, mode: Mode): Profile {
  const values = { genres: [], subgenres: [], moods: [], characteristics: [], instrumentation: [], ...row[provider] };
  const meta = { artist: row.artist, firstReleaseDate: row.year };
  if (mode === "legacy") return { ...meta, insights: values };
  function section(field: TagField) {
    const keys = values[field].flatMap(term => {
      const match = resolve(field, term);
      return match && match.kind !== "ambiguous" ? [match.key] : [];
    });
    return [...new Set(keys)].slice(0, mode === "capped" ? tagLimit : Infinity)
      .map(id => ({ id, label: labels.get(categoryOf(field) + ":" + id)! }));
  }
  return { ...meta, insights: {
    genres: section("genres"), subgenres: section("subgenres"), moods: section("moods"),
    characteristics: section("characteristics"), instrumentation: section("instrumentation"),
  } };
}

// Position fixes identity and recency. A shared work always uses distinct recordings.
function evaluate(set: Library, provider: Provider, mode: Mode) {
  const evidence: Evidence[] = [set.target, ...set.candidates].map((row, i) => ({
    albumId: uuid(i), title: String(i), artist: row.artist || "Unknown artist",
    savedAt: new Date(i * 1000).toISOString(), scannedAt: null, artists: [uuid(i + 1000)],
    releaseId: uuid(i + 2000), recordings: [uuid(i + 3000)], people: [],
    works: i === 0 || set.candidates[i-1].work
      ? [{ workId: uuid(4000), title: "Work", recordingId: uuid(i + 3000) }] : [],
  }));
  const [target, ...prior] = [set.target, ...set.candidates].map((row, i) => ({
    ...profile(row, provider, mode), ...evidence[i],
  }));
  const left = prepare(target);
  const shared = new Set<string>();
  const eligible = prior.flatMap((item, index) => {
    const right = prepare(item);
    for (const field of ["genres", "moods", "characteristics", "instrumentation"] as const) {
      for (const term of left[field]) if (right[field].has(term)) {
        // A spelling change alone is not lost evidence.
        const match = mode === "legacy" ? resolve(field, term) : null;
        const key = match && match.kind !== "ambiguous" ? match.key : term;
        shared.add([index + 1, field, key].join(":"));
      }
    }
    const match = compare(left, right);
    return match.enoughEvidence && match.score >= cutoff ? [index + 1] : [];
  });
  const sound = rank(target, prior);
  const final = combine(sound, target.albumId, evidence, true).items;
  const ids = final.map(item => Number(item.title));
  const missed = set.candidates.flatMap((c, i) => c.relevant && !ids.includes(i + 1) ? [i + 1] : []);
  const falsePositives = ids.filter(i => !set.candidates[i-1].relevant);
  return { eligible, shared, ids, missed, falsePositives, reasons: final.map(item =>
    [item.title, item.sharedTags.length ? "sound" : "", item.connection ? "work" : ""].filter(Boolean).join("+")) };
}

function report(sets: Library[], provider: Provider, mode: Mode) {
  const cases = sets.map((set, i) => {
    const before = evaluate(set, provider, "legacy");
    const result = evaluate(set, provider, mode);
    const lost = [...before.shared].filter(key => !result.shared.has(key));
    return {
      library: i + 1, sound: result.eligible, final: result.reasons,
      missed: result.missed, falsePositives: result.falsePositives,
      gained: result.eligible.filter(id => !before.eligible.includes(id)),
      dropped: before.eligible.filter(id => !result.eligible.includes(id)),
      changed: result.ids.join() !== before.ids.join(), lost: lost.map(key => key.split(":")[1]),
    };
  });
  const count = (field: "sound" | "final" | "missed" | "falsePositives" | "gained" | "dropped" | "lost") =>
    cases.reduce((sum, item) => sum + item[field].length, 0);
  const hits = count("final") - count("falsePositives");
  return { cases, metrics: {
    provider, mode, pairs: sets.reduce((n, set) => n + set.candidates.length, 0),
    eligible: count("sound"), gained: count("gained"), dropped: count("dropped"),
    hits, precisionAt3: +(hits / (3 * sets.length)).toFixed(3),
    missed: count("missed"), falsePositives: count("falsePositives"),
    covered: cases.filter(c => c.final.length).length, changedLists: cases.filter(c => c.changed).length,
    lost: count("lost"),
  } };
}

function paired(p: Profile) {
  return { artist: p.artist, year: p.firstReleaseDate, openai: p.insights, gemini: p.insights };
}

const dense = { genres: ["jazz"], moods: ["Warm","Tense","Playful","Joyful","Calm","Dreamy",
  "Peaceful","Angry","Sad","Reflective","Dark","Bright"] };
const same = (values: z.input<typeof tags>) => ({ openai: values, gemini: values });
const fixtures = z.array(library).parse([
  ...[...calibration, ...validation].map(([, relevant, left, right]) =>
    ({ target: paired(left), candidates: [{ ...paired(right), relevant }] })),
  { target: same(dense), candidates: [
    { ...same(dense), relevant: true, work: true },
    { ...same({ genres: ["jazz"], moods: ["Dreamy","Peaceful"] }), relevant: true },
    { ...same({ genres: ["jazz"], moods: ["Warm"] }), relevant: false },
    { ...same({ genres: ["metal"] }), relevant: true, work: true },
  ] },
  { target: { openai: { genres: ["zeuhl"], instrumentation: ["Drums"] },
    gemini: { genres: ["zeuhl"], instrumentation: ["Drum kit"] } }, candidates: [
    { ...same({ genres: ["zeuhl"], instrumentation: ["Drum kit"] }), relevant: true },
    { ...same({ genres: ["zeuhl"], instrumentation: ["Drums"] }), relevant: true },
    { ...same({ genres: ["zeuhl"], instrumentation: ["Drums"] }), relevant: true, work: true },
    { ...same({}), relevant: true, work: true },
  ] },
]);

test("freeze sound eligibility, ordered results and independent work reasons on paired fixtures", () => {
  const sets = fixtures;
  const results = (["openai","gemini"] as const).flatMap(provider =>
    (["legacy","normalized","capped"] as const).map(mode => report(sets, provider, mode)));
  console.log("Synthetic fixtures", sets.length, "libraries", data.version);
  console.table(results.map(r => r.metrics));
  for (const { metrics, cases } of results) {
    expect(cases.map(c => [c.sound.join(","), c.final.join(",")].join("/")).join(" "))
      .toMatchSnapshot(metrics.provider + " " + metrics.mode);
  }
});

const file = process.env.VOCABULARY_REVIEW_FILE;
if (file) test("evaluate local paired review libraries", () => {
  const sets = z.array(library).min(1).parse(JSON.parse(readFileSync(file, "utf8")));
  for (const provider of ["openai", "gemini"] as const) {
    for (const mode of ["legacy", "normalized", "capped"] as const) {
      const result = report(sets, provider, mode);
      console.log("Local review", JSON.stringify(result));
      expect(result.cases).toHaveLength(sets.length);
    }
  }
});

test("reject incomplete provider pairs, oversized tags and missing relevance judgments", () => {
  const candidate = { ...same({}), relevant: false };
  expect(library.safeParse({ target: { openai: {} }, candidates: [candidate] }).success).toBe(false);
  expect(library.safeParse({ target: same({ moods: Array(13).fill("Warm") }), candidates: [candidate] }).success).toBe(false);
  expect(library.safeParse({ target: same({}), candidates: [same({})] }).success).toBe(false);
});
