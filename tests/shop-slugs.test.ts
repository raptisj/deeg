import { expect, test } from "vitest";
import { planRegistration } from "../scripts/register-shop.mjs";

const branch = {
  name: "Father Herbie Records", address: "9 Kallari", neighbourhood: "White Tower",
  city: "Thessaloniki", country: "Greece",
};

test.each([
  ["Father Herbie Records", "Thessaloniki", "Greece", "father-herbie-records-skg"],
  ["Λωτός Record Shop", "ΘΕΣΣΑΛΟΝΙΚΗ", "Ελλάδα", "lotos-record-shop-skg"],
  ["D.J.’s  Café & Vinyl", "Αθήνα", "GR", "djs-cafe-vinyl-ath"],
  ["Βινύλιο", "Athens", "Greece", "vinylio-ath"],
  ["Groove", "Νέα Μουδανιά", "Greece", "groove-nea-moudania"],
  ["Groove", "Athens", "USA", "groove-athens"],
])("generates a slug for %s in %s", (name, city, country, slug) => {
  expect(planRegistration({ ...branch, name, city, country }, []).slug).toBe(slug);
});

test("reserves inactive slugs, disambiguates branches and keeps earlier URLs", () => {
  const base = "father-herbie-records-skg";
  const old = { ...branch, slug: base, active: false, id: "original" };
  const another = { ...branch, address: "2 Road" };
  const area = base + "-white-tower";
  expect(planRegistration(another, [old]).slug).toBe(area);
  expect(planRegistration({ ...branch, address: "3 Road" }, [old, { ...old, ...another, slug: area }]).slug)
    .toBe(area + "-2");
  expect(planRegistration(branch, [{ ...old, slug: "legacy" }])).toEqual({ slug: "legacy", existingId: old.id });
  expect(() => planRegistration({ ...branch, city: "Θεσσαλονίκη", country: "GR" }, [old])).toThrow("Conflicting");
});

test("rejects empty or oversized generated URLs", () => {
  for (const name of ["...", "x".repeat(200)]) {
    expect(() => planRegistration({ ...branch, name }, [])).toThrow();
  }
});

import { parseImport, prepareImport } from "../scripts/register-shop.mjs";

test("validate platform profiles, website and contacts before database access", () => {
  expect(parseImport({ ...branch, phone: "+302310000000", email: "hello@example.org",
    website: "https://shop.example.org/", instagram: "https://instagram.com/demo.records",
    facebook: "https://www.facebook.com/demo", discogs: "https://www.discogs.com/seller/Demo/profile" })).toHaveLength(1);
  for (const invalid of [
    { website: "javascript:alert(1)" }, { website: "https://user@example.com" },
    { instagram: "https://instagram.com.example.org/shop" }, { facebook: "http://facebook.com/name" },
    { discogs: "https://www.discogs.com/release/123" }, { phone: "tel:123" }, { email: "bad" },
    { slug: "override" }, { active: false }, { id: "fake" },
  ]) expect(() => parseImport([{ ...branch, ...invalid }])).toThrow();
});

test("UUID patches preserve unspecified contacts, reject duplicates and reserve proposed slugs", () => {
  const id = "550e8400-e29b-41d4-a716-446655440000";
  const old = { ...branch, id, slug: "original", active: true, verified_at: null, updated_at: "initial",
    latitude: null, longitude: null, locationSource: null, locationVerifiedAt: null, website: "https://shop.example.org" };
  expect(prepareImport({ id, website: null, name: "New" }, [old])[0]).toMatchObject({
    slug: "original", id, data: { name: "New", website: old.website },
  });
  expect(() => prepareImport({ id, name: "Unknown" }, [])).toThrow("Unknown");
  expect(() => prepareImport([{ id }, { id }], [old])).toThrow("repeated");
  expect(prepareImport([branch, { ...branch, address: "Other" }], []).map(x => x.slug))
    .toEqual(["father-herbie-records-skg", "father-herbie-records-skg-white-tower"]);
});
