import { expect, test } from "vitest";
import { randomUUID } from "node:crypto";
import { coverage, researchExport } from "../scripts/shop-locations.mts";
import { parseImport, prepareImport } from "../scripts/register-shop.mjs";

const branch = { name: "Records", address: "1 Street", neighbourhood: "Centre", city: "Athens", country: "GR" };
const point = { latitude: 38, longitude: 23, locationSource: "manual" as const };
const id = randomUUID();
const row = { ...branch, ...point, id, slug: "records", updated_at: "today", verified_at: null,
  active: true, locationVerifiedAt: "today", email: "hello@example.org", website: "https://records.example.org" };

test("offline imports require a complete verified point and unique UUIDs within 100 entries", () => {
  for (const target of [branch, { id }]) {
    expect(parseImport({ ...target, ...point })).toEqual([{ ...target, ...point }]);
    for (const invalid of [{ latitude: 12 }, { ...point, longitude: null }, { ...point, locationSource: "unknown" },
      { ...point, latitude: 0, longitude: 0 }, { ...point, locationVerifiedAt: "today" }]) {
      expect(() => parseImport({ ...target, ...invalid })).toThrow();
    }
  }
  expect(() => parseImport([{ id }, { id: id.toUpperCase(), ...point }])).toThrow("repeated");
  const items = Array.from({ length: 100 }, () => ({ id: randomUUID(), ...point }));
  expect(parseImport(items)).toHaveLength(100);
  expect(() => parseImport([...items, branch])).toThrow();
});

test("coordinate planning respects omissions, moves and unchanged points", () => {
  expect(prepareImport({ id, ...point }, [row])).toEqual([]);
  expect(prepareImport({ id, name: "New" }, [row])[0].location).toBeUndefined();
  expect(prepareImport({ id, city: "Porto" }, [row])[0].location).toBeNull();
  expect(prepareImport({ id, city: "Porto", ...point }, [row])[0].location).toEqual(point);
  expect(prepareImport({ id, ...point, locationSource: "openstreetmap" }, [row])[0].action).toBe("location");
  expect(() => prepareImport({ id: randomUUID(), ...point }, [row])).toThrow("Unknown");
});

test("research omits private branches and contacts, groups Greek aliases and separates inactive branches", () => {
  const data = researchExport([row,
    { ...row, id: randomUUID(), city: "Αθήνα", country: "Ελλάδα", latitude: null, longitude: null,
      locationSource: null, locationVerifiedAt: null },
    { ...row, id: randomUUID(), active: false, country: "USA" },
    { ...row, id: randomUUID(), slug: "johns-test-shop-skg" },
  ], false);
  expect(data.branches).toHaveLength(3);
  expect(Object.keys(data.branches[0]).sort()).toEqual(["id", "slug", "name", "address", "neighbourhood",
    "city", "country", "active", "updated_at", "latitude", "longitude", "locationSource", "locationVerifiedAt"].sort());
  const report = coverage(data.branches);
  expect(report.total).toEqual({ active: 2, verified: 1, missing: 1, inactive: 1, coverage: "50.0%" });
  expect(report.cities).toHaveLength(2);
  expect(report.cities[0]).toMatchObject({ active: 2, missing: 1, inactive: 0 });
  expect(report.cities[1]).toMatchObject({ active: 0, inactive: 1, coverage: "—" });
});
