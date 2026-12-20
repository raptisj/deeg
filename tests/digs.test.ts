import { expect, test } from "vitest";
import { homeSections, parseDigQuery, type Dig } from "../src/lib/digs";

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
