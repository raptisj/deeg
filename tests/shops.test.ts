import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { duration, parseSelection, storeSelection } from "../src/features/shops/session";
import { groupShops, type Branch } from "../src/lib/shops";

test("recent shops keep the latest three branches and leave older shops available alphabetically", () => {
  const branches = ["C", "B", "D", "Z", "A"].map((name, i): Branch => ({
    id: randomUUID(), slug: name.toLowerCase(), name, address: "Road", neighbourhood: "Centre",
    city: "City", country: "GR", contacts: {}, discoveries: i < 4 ? 1 : 0, wanted: 0,
    lastScan: i < 4 ? new Date(2020, 0, 5 - i).toISOString() : null,
  }));
  const [first, second, third, older, unvisited] = branches;
  expect(groupShops(branches)).toEqual({ recent: [first, second, third], others: [unvisited, older] });
  expect(groupShops([older, unvisited])).toEqual({ recent: [older], others: [unvisited] });
  expect(groupShops([unvisited])).toEqual({ recent: [], others: [unvisited] });
});

test("the shop expires at two hours, is account-specific and ignores corrupt storage", () => {
  const shop = { id: randomUUID(), name: "Demo", address: "Road", neighbourhood: "Centre", city: "City" };
  const raw = JSON.stringify({ owner: "one", shop, expires: duration });
  expect(parseSelection(raw, "one", duration - 1)?.shop).toEqual(shop);
  expect(parseSelection(raw, "one", duration)).toBeNull();
  expect(parseSelection(raw, "one", -1)).toBeNull();
  expect(parseSelection(raw, "two", 0)).toBeNull();
  expect(parseSelection("bad", "one", 0)).toBeNull();
  expect(() => storeSelection(null)).not.toThrow();
});
