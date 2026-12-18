import { expect, test } from "vitest";
import { calibration, validation } from "./similarity-examples";
import { compare, prepare, type Profile } from "../src/server/similarity/score";
import { cutoff, rank } from "../src/server/similarity/rank";

const full: Profile = {
  firstReleaseDate: "1980-03", artist: "The Example",
  insights: { genres: ["soul"], subgenres: ["R&B"], moods: ["warm"], characteristics: ["syncopated"], instrumentation: ["sax"] },
};
const blank: Profile = {
  firstReleaseDate: null, artist: "Various Artists",
  insights: { genres: [], subgenres: [], moods: [], characteristics: [], instrumentation: [] },
};

test("case, Unicode, whitespace, spelling and duplicate tags normalize consistently", () => {
  const alternate = {
    ...full, artist: " THE  example ", firstReleaseDate: "1989",
    insights: { ...full.insights, genres: [" SOUL ", "rhythm  and blues", "soul"], subgenres: [], instrumentation: ["saxophone"] },
  };
  expect(compare(prepare(full), prepare(alternate)).score).toBe(100);
  expect(prepare({ ...full, artist: "café" }).credit).toBe(prepare({ ...full, artist: "cafe\u0301" }).credit);
});

test("weighted Jaccard uses unions, zero for missing inputs and no rescaling", () => {
  const partial = { ...blank, insights: { ...blank.insights, genres: ["soul", "pop"], moods: ["warm", "cool"] } };
  const result = compare(prepare(full), prepare(partial));
  expect(result).toMatchObject({ score: 22.5, enoughEvidence: true });
  expect(compare(prepare(partial), prepare(full))).toEqual(result);
  expect(result.sharedTags).toEqual([
    { category: "genre", name: "soul" },
    { category: "mood", name: "warm" },
  ]);
  expect(compare(prepare(blank), prepare(blank))).toMatchObject({ score: 0, enoughEvidence: false });
  expect(compare(prepare(full), prepare({ ...full, firstReleaseDate: "1990", artist: "The Example feat. X" })).score).toBe(85);
});

test("metadata, unknowns and a single musical category cannot force a match", () => {
  const sparse = { ...full, insights: { ...blank.insights, moods: [" N/A "], genres: ["soul"], characteristics: ["unknown"] } };
  expect(compare(prepare(sparse), prepare(sparse))).toMatchObject({ score: 45, enoughEvidence: false });
  for (const artist of ["Various Artists", "[unknown]", "Anonymous", "Unknown Artist", ""]) {
    const item = prepare({ ...blank, artist });
    expect(compare(item, item).score).toBe(0);
  }
});

test("cutoff is the median best integer by F1 on labeled calibration pairs only", () => {
  const pairs = calibration.map(([, label, a, b]) => ({ label, ...compare(prepare(a), prepare(b)) }));
  const scores = Array.from({ length: 101 }, (_, threshold) => {
    const predicted = pairs.filter((pair) => pair.enoughEvidence && pair.score >= threshold);
    return 2 * predicted.filter((pair) => pair.label).length /
      (predicted.length + pairs.filter((pair) => pair.label).length);
  });
  const best = scores.flatMap((f1, index) => f1 === Math.max(...scores) ? [index] : []);
  expect(best).toEqual([31, 32, 33, 34, 35]);
  expect(cutoff).toBe(best[Math.floor(best.length / 2)]);
  expect(scores[cutoff]).toBe(1);
});

test.each(validation)("separate synthetic check — %s", (_, expected, left, right) => {
  const result = compare(prepare(left), prepare(right));
  expect(result.enoughEvidence && result.score >= cutoff).toBe(expected);
});

test("rank excludes self and sorts by score, latest activity then stable ID without revealing scores", () => {
  function item(n: number, day: number) {
    return { ...full, albumId: "00000000-0000-4000-8000-00000000000" + n, title: "Test " + n,
      scannedAt: "2026-01-0" + day + "T00:00:00.000000Z", savedAt: null };
  }
  const current = item(1, 9);
  const candidates = [current, item(5, 1), item(3, 1), item(2, 1),
    { ...item(4, 1), savedAt: item(4, 2).scannedAt }, { ...item(6, 8), artist: "Other" }];
  const result = rank(current, candidates);
  expect(result.items.map((row) => row.title)).toEqual(["Test 4", "Test 2", "Test 3"]);
  expect(rank(current, candidates.reverse())).toEqual(result);
  expect(result.items[0]).toMatchObject({
    decade: 1980, sameCredit: true,
    sharedTags: [
      { category: "genre", name: "rhythm and blues" },
      { category: "mood", name: "warm" },
      { category: "musical characteristic", name: "syncopated" },
      { category: "instrumentation", name: "saxophone" },
    ],
  });
  expect(result.items[0]).not.toHaveProperty("score");
  expect(rank(current, [current, { ...item(7, 2), ...blank }])).toEqual({ items: [] });
});
