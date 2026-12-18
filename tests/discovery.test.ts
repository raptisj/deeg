import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { listPage, listSearch, parseDiscoveryQuery, saveLibraryItem } from "../src/lib/discovery";

test("discovery parameters preserve precise timestamps and normalize terms", () => {
  const id = randomUUID();
  const time = "2026-12-15T16:30:01.123456Z";
  expect(parseDiscoveryQuery(new URLSearchParams())).toEqual({ limit: 20 });
  expect(parseDiscoveryQuery(new URLSearchParams({ q: "  100%  ", cursor: time + "~" + id, limit: "100" })))
    .toEqual({ q: "100%", cursor: [time, id], limit: 100 });
});

test("discovery rejects unknown, ambiguous and malformed inputs", () => {
  for (const input of ["total=true", "status=all", "status=want&status=have", "q=a&q=b", "userId=mine", "q=+", "q=%00", "limit=101", "limit=0", "limit=-1",
    "limit=1.5", "cursor=x", "cursor=2026-01-02T00:00:00.000000Z~bad", "q=" + "a".repeat(201)]) {
    expect(parseDiscoveryQuery(new URLSearchParams(input))).toBeUndefined();
  }
  expect(saveLibraryItem.safeParse({ albumId: randomUUID(), status: "have", userId: "other" }).success).toBe(false);
});

test("list URLs normalize search and reject unbounded or malformed batch counts", () => {
  expect(listSearch.parse("  A & B  ")).toBe("A & B");
  expect(listSearch.parse("a".repeat(201))).toBe("");
  expect(listPage.parse("3")).toBe(3);
  for (const page of [null, "0", "-2", "2.5", "1e9", "99999999"]) {
    expect(listPage.parse(page)).toBe(1);
  }
});
