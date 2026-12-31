import { expect, test } from "vitest";
import { shopCoordinates } from "../src/lib/shop-coordinates";

const point = { latitude: 40.63, longitude: 22.94, locationSource: "manual" };

test("accepts verified points on geographic boundaries and either zero axis", () => {
  for (const locationSource of ["manual", "openstreetmap", "overture", "official_website"]) {
    for (const [latitude, longitude] of [[-90, -180], [90, 180], [0, 5], [-5, 0]]) {
      const input = { latitude, longitude, locationSource };
      expect(shopCoordinates.parse(input)).toEqual(input);
    }
  }
});

test("rejects incomplete, invalid or placeholder points and supplied verification dates", () => {
  for (const invalid of [
    { latitude: undefined }, { longitude: null }, { locationSource: undefined },
    { latitude: NaN }, { longitude: Infinity }, { latitude: -Infinity },
    { latitude: -90.01 }, { latitude: 91 }, { longitude: 181 }, { longitude: -181 },
    { latitude: 0, longitude: -0 }, { latitude: "40" }, { locationSource: "guess" },
    { locationVerifiedAt: "2026-01-01" },
  ]) expect(shopCoordinates.safeParse({ ...point, ...invalid }).success).toBe(false);
});
