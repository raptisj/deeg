import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { project, report, resolver } from "../scripts/insight-backfill.mjs";
import { options, snapshot } from "../scripts/vocabulary.mjs";

const data = snapshot();
const resolve = resolver(data);
const empty = { genres: [], subgenres: [], moods: [], characteristics: [], instrumentation: [] };
const base = { id: randomUUID(), revision: randomUUID(), ai: empty, personal: null };

test("map canonical keys, names and reviewed aliases in order, cap after deduplication", () => {
  const totals = report();
  const hip = resolve("genres", "hip hop")!.key;
  const result = project({ ...base, ai: { ...empty,
    genres: [" HIP-HOP ", hip, "hip  hop", "rap", "unlisted"],
    subgenres: ["hiphop"], moods: ["Melancholy", "melancholic", "Fun", "Angry", "Sadness", "Tense", "Epic", "Cold"],
    instrumentation: ["Synth", "Sax", "Drums", "Gu\u0308iro"],
  } }, resolve, totals);
  expect(result?.ai).toEqual({ ...empty, genres: [hip], subgenres: [hip],
    moods: ["melancholic", "fun", "angry", "tense", "epic"], instrumentation: ["synthesizer", "saxophone", "drum-kit", "guiro"] });
  expect(totals.ai.genres).toMatchObject({ exact: 2, alias: 1, ambiguous: 1, unmatched: 1, duplicates: 2 });
  expect(totals.ai.moods).toMatchObject({ duplicates: 1, overflow: 1, retained: 5 });
  expect(totals.ai.instrumentation).toMatchObject({ alias: 3, ambiguous: 0 });
  expect(resolve("moods", "Sarcastic")?.kind).toBe("ambiguous");
  expect(resolve("genres", "hyper techno")?.key).not.toBe(resolve("genres", "hypertechno")?.key);
  expect(resolve("genres", "be bop")?.kind).toBe("ambiguous");
  expect(resolve("moods", "synth")).toBeUndefined();
});

test("compare all personal genre fields before truncation and preserve uncertainty", () => {
  const ai = { ...empty, genres: ["Jazz", "hip hop"] };
  for (const [genres, expected] of [
    [["hip-hop", "Jazz"], "none"], [[], "cleared"], [["Jazz"], "changed"], [["unknown"], "review"],
  ] as const) {
    const totals = report();
    const mapped = project({ ...base, ai, personal: { ...empty, genres } }, resolve, totals);
    expect(mapped?.genre_override).toBe(expected);
    expect(totals.personal.genres.retained).toBe(mapped?.personal?.genres.length);
  }
  const five = ["jazz","rock","hip hop","pop","punk"];
  expect(project({ ...base, ai: { ...empty, genres: five },
    personal: { ...empty, genres: [...five,"blues"] } }, resolve, report())?.genre_override).toBe("changed");
});

test("skip malformed historical input without logging private values", () => {
  const totals = report();
  expect(project({ ...base, personal: { moods: ["private"] } }, resolve, totals)).toBeNull();
  expect(totals.invalid).toBe(1);
  expect(JSON.stringify(totals)).not.toContain("private");
  expect(options(["production-backfill", "--dry-run"])).toMatchObject({ mapping: true, production: true, write: false });
  expect(options(["backfill"])).toMatchObject({ mapping: true, production: false, write: true });
  expect(() => options(["backfill", "--production"])).toThrow();
});
