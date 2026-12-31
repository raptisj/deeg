import { expect, test } from "vitest";
import { directions, shopBounds, shopPoints } from "../src/lib/shop-map";
import { filterShops, shopList } from "../src/lib/shops";

const shop = { id: crypto.randomUUID(), name: "First", slug: "first", address: "Street 1", city: "Athens",
  country: "GR", neighbourhood: "Centre", contacts: {}, lastScan: "2026-01-02T00:00:00Z",
  wanted: 2, discoveries: 3, location: { longitude: 23, latitude: 38 } };

test("filtered branches produce anonymous longitude-first points, including distinct overlapping shops", () => {
  const { recent, others } = filterShops([shop, { ...shop, slug: "second", lastScan: null },
    { ...shop, slug: "missing", lastScan: null, location: null }, { ...shop, slug: "away", city: "Patras" }],
    "Athens", "centre");
  const points = shopPoints([...recent, ...others, shop]);
  expect(points.features).toEqual([0, 1].map(index => ({
    type: "Feature", properties: { index }, geometry: { type: "Point", coordinates: [23, 38] },
  })));
  expect(shopBounds(points)).toEqual([[23,38],[23,38]]);
  expect(new URL(directions(shop)).searchParams.get("destination")).toBe("Street 1, Athens, GR");
});

test("bounds ignore missing pins and the directory rejects incomplete or invalid locations", () => {
  expect(shopBounds(shopPoints([{ ...shop, location: null }]))).toBeNull();
  expect(shopBounds(shopPoints([shop, { ...shop, slug: "other", location: { longitude: 26, latitude: 37 } }])))
    .toEqual([[23,37],[26,38]]);
  for (const location of [{ latitude: 12 }, { latitude: 0, longitude: 0 }, { latitude: 97, longitude: 1 },
    { ...shop.location, locationSource: "manual" }]) expect(shopList.safeParse([{ ...shop, location }]).success).toBe(false);
});
