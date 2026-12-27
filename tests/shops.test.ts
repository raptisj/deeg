import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { duration, parseSelection, storeSelection } from "../src/features/shops/session";
import { filterShops, groupShops, type Branch } from "../src/lib/shops";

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

test("filter before grouping, ignore missing cities and match accents across fields", () => {
  const branch = {
    id: randomUUID(), slug: "demo", name: "Δίσκοι", address: "Sina 21", neighbourhood: "Centre",
    city: "Athens", country: "GR", contacts: {}, discoveries: 1, wanted: 0,
    lastScan: new Date().toISOString(),
  };
  const other = { ...branch, city: "Thessaloniki" };
  const shops = [other, other, other, branch];
  expect(filterShops(shops, "Athens", "  δισκοι   CENTRE 21 ")).toEqual({
    cities: ["Athens", "Thessaloniki"], city: "Athens", recent: [branch], others: [],
  });
  expect(filterShops(shops, "Athens", "Thessaloniki").recent).toEqual([]);
  expect(filterShops([branch], "Missing", " ")).toMatchObject({ city: "", recent: [branch] });
  expect(filterShops(shops, "Missing", "Athens")).toMatchObject({ city: "", recent: [branch] });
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
