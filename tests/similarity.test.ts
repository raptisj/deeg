import { expect, test } from "vitest";
import { calibration, validation } from "./similarity-examples";
import { compare, prepare } from "../src/server/similarity/score";
import { cutoff, rank } from "../src/server/similarity/rank";

const full = {
  firstReleaseDate: "1980-03", artist: "The Example",
  insights: { genres: ["soul"], subgenres: ["R&B"], moods: ["warm"], characteristics: ["syncopated"], instrumentation: ["sax"] },
};
const blank = {
  firstReleaseDate: null, artist: "Various Artists",
  insights: { genres: [], subgenres: [], moods: [], characteristics: [], instrumentation: [] },
};

test("case, Unicode, whitespace, spelling and duplicate tags normalize consistently", () => {
  const alternate = {
    ...full, artist: " THE  example ", firstReleaseDate: "1989",
    insights: { ...full.insights, genres: [" SOUL ", "rhythm  and blues", "soul"], subgenres: [], instrumentation: ["saxophone"] },
  };
  expect(compare(prepare(full), prepare(alternate)).score).toBe(90);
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
  expect(compare(prepare(sparse), prepare(sparse))).toMatchObject({ score: 35, enoughEvidence: false });
  for (const artist of ["Various Artists", "[unknown]", "Anonymous", "Unknown Artist", ""]) {
    const item = prepare({ ...blank, artist });
    expect(compare(item, item).score).toBe(0);
  }
});

test("release dates cannot lift a 30-point sound match over the cutoff", () => {
  const target = { ...full, artist: "A", albumId: "a" };
  for (const firstReleaseDate of ["1989", "2001", null]) {
    const candidate = {
      ...blank, artist: "B", firstReleaseDate,
      insights: { ...blank.insights, characteristics: ["syncopated"], instrumentation: ["sax"] },
      albumId: "00000000-0000-4000-8000-000000000001", title: "Test",
      scannedAt: "2026-01-01T00:00:00Z", savedAt: null,
    };
    expect(compare(prepare(target), prepare(candidate))).toMatchObject({ score: 30, enoughEvidence: true });
    expect(rank(target, [candidate]).items).toEqual([]);
  }
});

test("the 33-point cutoff excludes two previously decade-dependent pairs without adding false positives", () => {
  expect(cutoff).toBe(33);
  const errors = calibration.filter(([, label, a, b]) => {
    const match = compare(prepare(a), prepare(b));
    return label !== (match.enoughEvidence && match.score >= cutoff);
  });
  expect(errors.map(([name]) => name)).toEqual([
    "style and period with partial mood overlap",
    "matching rhythm and percussion from one decade",
  ]);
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
    decade: null, sameCredit: true,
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
