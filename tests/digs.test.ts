import { expect, test } from "vitest";
import { range, time } from "../src/features/digs/previews";
import { digCount, homeSections, parseDigQuery, type Dig } from "../src/lib/digs";

test("a completed dig shows one time only for a single entry", () => {
  const start = "2026-12-29T11:11:00Z";
  const dig: Dig = {
    id: "visit", shop: null, start, end: start, expiresAt: null, scans: 1,
    searches: 0, albums: 1, wanted: 0, have: 0, matches: 1, items: [],
  };
  expect(range(dig)).toBe(time(start));
  expect(range({ ...dig, scans: 2 })).toBe(time(start) + " – " + time(start));
});

test("dig summaries separate manual searches from cover scans", () => {
  expect(digCount({ scans: 1, searches: 1 })).toBe("1 manual search");
  expect(digCount({ scans: 2, searches: 0 })).toBe("2 scans");
  expect(digCount({ scans: 3, searches: 2 })).toBe("1 scan · 2 manual searches");
});

test("rejects ambiguous or cross-view filters and invalid dig cursors", () => {
  for (const raw of ["view=home&userId=x", "view=archive&cursor=x", "view=shop",
    "view=archive&view=home", "view=detail&anchor=123", "view=archive&limit=21", "view=home&status=want"]) {
    expect(parseDigQuery(new URLSearchParams(raw))).toBeUndefined();
  }
  expect(parseDigQuery(new URLSearchParams("view=archive"))).toEqual({ view: "archive", limit: 20 });
});

test("Home excludes the current dig and flattens only the latest three completed visits for recents", () => {
  const digs = Array.from({ length: 5 }, (_, i) => ({
    id: String(i), expiresAt: i === 0 ? new Date().toISOString() : null, items: [{ id: String(i) }],
  })) as Dig[];
  expect(homeSections([])).toEqual({ current: undefined, recent: [], scans: [] });
  expect(homeSections(digs.slice(0, 1)).recent).toEqual([]);
  expect(homeSections(digs).recent).toEqual(digs.slice(1, 4));
  expect(homeSections(digs).scans.map(item => item.id)).toEqual(["1", "2", "3"]);
  digs[0].expiresAt = null;
  expect(homeSections(digs).recent).toEqual(digs.slice(0, 3));
});
