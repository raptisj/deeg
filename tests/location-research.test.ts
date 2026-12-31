import { placeSchema, prepareComparison } from "../scripts/location-research/overture.mts";
import { assessDraft } from "../scripts/location-research/draft.mts";
import { expect, test } from "vitest";
import { recheck } from "../scripts/location-research/recheck.mts";
import { assess, attachNotes, readIndex, render } from "../scripts/location-research/research.mts";
import { makeMatcher } from "../scripts/location-research/match.mts";
import { privateShopSlug } from "../src/lib/private-shop";

const branch = { id: crypto.randomUUID(), name: "Noise Records", address: "Dimitriou Margariti 5",
  city: "SKG", neighbourhood: "Centre", country: "GR", slug: "noise", updated_at: "2026-12-01",
  latitude: null, longitude: null, locationVerifiedAt: null, locationSource: null, active: true };
const point = { ref: "node/1", latitude: 40.63, longitude: 22.95,
  "addr:city": "Θεσσαλονίκη", "addr:street": "Δημητρίου Μαργαρίτη", "addr:housenumber": "5" };
const shop = { ...point, shop: "music", name: "NOISE" };
const header = { source: "greece.osm.pbf", timestamp: "2026-12-30T21:21:26Z" };
const index = [header, shop].map(row => JSON.stringify(row)).join("\n");
const snapshot = { environment: "local", exportedAt: "2026-12-31T12:00:00Z", branches: [branch] };

test("greek addresses, initials, floor evidence and distinct units are preserved", () => {
  expect(makeMatcher([shop])(branch).category).toBe("storefront");
  const match = makeMatcher([{ ...point, entrance: "yes", "addr:unit": "2" }]);
  const result = match({ ...branch, address: "D. Margariti 5, first floor" });
  expect(result.category).toBe("entrance");
  expect(result.candidates[0].flags.join()).toContain("unit");
  expect(match({ ...branch, address: "D. Margariti 5A" }).candidates).toHaveLength(0);
  expect(match({ ...branch, address: "D. Margariti 15" }).candidates).toHaveLength(0);
  expect(match({ ...branch, address: "D. Margariti" }).candidates).toHaveLength(0);
  expect(match({ ...branch, country: "USA" }).candidates).toHaveLength(0);
  expect(makeMatcher([{ ...point, ref: "way/2" }])(branch).category).toBe("building");
});

test("city anchors only restrict candidates, never provide coordinates", () => {
  const centre = { ref: "node/2", latitude: 40.64, longitude: 22.94, place: "city", name: "Θεσσαλονίκη" };
  const noCity = { ...point, "addr:city": undefined };
  expect(makeMatcher([centre])(branch).category).toBe("unresolved");
  expect(makeMatcher([noCity])(branch).category).toBe("unresolved");
  expect(makeMatcher([centre, noCity])(branch).candidates[0].flags.join()).toContain("municipal");
  expect(makeMatcher([{ ...centre, municipality: "relation/1" }, { ...noCity, municipality: "relation/2" }])(branch).candidates).toHaveLength(0);
  expect(makeMatcher([{ ...shop, shop: "hairdresser_supply", "addr:housenumber": undefined }])(branch).candidates).toHaveLength(0);
  expect(makeMatcher([centre, { ...shop, latitude: 37 }])(branch).candidates).toHaveLength(0);
  expect(makeMatcher([{ ...shop, "addr:housenumber": "6" }])(branch).category).toBe("conflict");
  expect(makeMatcher([point, { ...shop, ref: "node/3" }])(branch).category).toBe("multiple");
});

test("preserves export provenance, separates shared premises, excludes test shops and limits the pilot", async () => {
  const second = { ...branch, id: crypto.randomUUID(), name: "</script><script>bad()</script>" };
  const input = { ...snapshot, branches: [branch, second,
    { ...branch, slug: privateShopSlug, id: crypto.randomUUID() },
    { ...branch, active: false, id: crypto.randomUUID() },
    { ...branch, city: "Paris", country: "France", id: crypto.randomUUID() }] };
  const full = assess(input, index, false);
  expect(full.branches).toHaveLength(4);
  expect(full).toMatchObject({ exportedAt: snapshot.exportedAt, extract: header });
  expect(full.branches[0]).toMatchObject({ ...branch, category: "multiple" });
  expect(full.branches[2].category).toBe("excluded");
  expect(full.branches[3].reason).toContain("Outside Greece");
  expect(assess(input, index, true).branches).toHaveLength(2);
  expect(await render(full)).not.toContain(second.name);
  expect(() => assess({ ...snapshot, branches: [branch, branch] }, index, false)).toThrow("Duplicate");
  expect(() => assess(snapshot, index.replace("node/1", "javascript:alert"), false)).toThrow();
});

test("binds address evidence to the exact export, rejects stale or unsafe review notes", () => {
  const report = assess(snapshot, index, false);
  const entry = { id: branch.id, address: branch.address, updated_at: branch.updated_at,
    note: "Check the entrance", checkedAt: "2026-12-31", url: "https://example.org/contact" };
  const notes = { exportedAt: snapshot.exportedAt, environment: "local", entries: [entry] };
  expect(attachNotes(report, notes).branches[0].research).toEqual(entry);
  for (const change of [{ environment: "production" }, { exportedAt: header.timestamp },
    { entries: [entry, entry] }, { entries: [{ ...entry, url: "javascript:alert(1)" }] },
    { entries: [{ ...entry, address: "Old" }] }, { entries: [{ ...entry, updated_at: "earlier" }] }]) {
    expect(() => attachNotes(report, { ...notes, ...change })).toThrow();
  }
});

test("keeps new registrations separate and excludes address and name collisions in either registry", () => {
  const draft = { name: "New Shop", address: "Spyrou Trikoupi 45", neighbourhood: "Centre",
    city: "Athens", country: "GR", website: "https://example.org/" };
  const existing = { ...draft, city: "Αθήνα", country: "Greece", address: "Different 3" };
  const production = { ...snapshot, environment: "production", branches: [{ ...branch, name: existing.name, city: existing.city, country: existing.country, active: false }] };
  const newShop = { ...draft, name: "Another Shop", address: "Spyridonos Trikoupi 45" };
  const input = [existing, newShop, { ...draft, name: "Third", city: branch.city, address: branch.address }];
  const report = assessDraft(input, [snapshot, production], index);
  expect(report.branches.map(row => row.category)).toEqual(["excluded", "unresolved", "excluded"]);
  expect(report.branches[1].registration).toEqual(newShop);
  expect(report.branches[1]).not.toHaveProperty("id");
  expect(assessDraft([draft, draft], [snapshot], index).branches.every(row => row.category === "excluded")).toBe(true);
  for (const invalid of [{ id: branch.id }, { latitude: 38 }, { website: "javascript:alert(1)" }]) {
    expect(() => assessDraft([{ ...draft, ...invalid }], [snapshot], index)).toThrow();
  }
  const match = makeMatcher([{ ...point, "addr:city": "Αθήνα", "addr:street": "Σπύρου Τρικούπη", "addr:housenumber": "45" }]);
  expect(match(newShop).candidates[0].flags).toContain("Street abbreviation or variant");
});

test("Overture compares aliases and numbered premises without changing OSM evidence", () => {
  const row = { ...branch, ...makeMatcher([shop])(branch) };
  const place = { id: crypto.randomUUID(), name: "Alias", aliases: ["Noise Records"],
    latitude: point.latitude, longitude: point.longitude, street: "Δημητρίου Μαργαρίτη 5",
    category: "music_store", status: "open" as const, confidence: 0.9, city: "Θεσσαλονίκη",
    sources: [{ dataset: "example", license: "CDLA-Permissive-2.0", updated: null }] };
  const review = prepareComparison(row, []);
  review.add(place);
  review.add(place);
  expect(review.finish()).toMatchObject({ outcome: "within 30 m", multiple: false,
    results: [{ kind: "name and address", distances: [{ ref: point.ref, metres: 0 }] }] });
  review.add({ ...place, id: crypto.randomUUID(), latitude: 40.64 });
  expect(review.finish()).toMatchObject({ multiple: true, results: [{}, { kind: "conflict" }] });
  expect(row.candidates).toHaveLength(1);
  const gap = { ...row, candidates: [] };
  const check = (changes: Partial<Parameters<typeof review.add>[0]>) => {
    const next = prepareComparison(gap, []);
    next.add({ ...place, ...changes });
    return next.finish();
  };
  expect(check({}).outcome).toBe("new lead");
  expect(check({ city: "Patras" }).outcome).toBe("unresolved");
  expect(check({ category: "bar", street: null }).outcome).toBe("unresolved");
  expect(check({ street: "Dimitriou Margariti 5A" }).results[0].kind).toBe("conflict");
  expect(check({ status: "permanently_closed" }).results[0].kind).toBe("withheld");
  expect(check({ sources: [] }).results[0].kind).toBe("withheld");
  expect(placeSchema.safeParse({ ...place, latitude: 91 }).success).toBe(false);
  expect(placeSchema.safeParse({ ...place, confidence: -1 }).success).toBe(false);
});

test("rechecks a verified branch independently and looks up a proposed move against the original UUID", () => {
  const saved = { ...branch, latitude: 38, longitude: 24, locationSource: "manual", locationVerifiedAt: "2026-12-30" };
  const registry = { ...snapshot, branches: [saved] };
  const lookup = readIndex(index);
  const request = { id: branch.id };
  const result = recheck(registry, [request], lookup);
  expect(result).toMatchObject({ environment: snapshot.environment, exportedAt: snapshot.exportedAt,
    rows: [{ id: branch.id, candidates: [{ evidence: shop }] }] });
  expect(result.rows[0]).not.toHaveProperty("latitude");
  const move = recheck(registry, [{ ...request, city: "Patras", address: "New Road 9" }], lookup);
  expect(move.rows[0]).toMatchObject({ current: { address: branch.address }, city: "Patras",
    address: "New Road 9", candidates: [] });
  expect(saved.address).toBe(branch.address);
  for (const invalid of [[request, request], [{ id: crypto.randomUUID() }], [{ ...request, latitude: 38 }]]) {
    expect(() => recheck(registry, invalid, lookup)).toThrow();
  }
  for (const row of [{ ...saved, active: false }, { ...saved, slug: privateShopSlug }]) {
    expect(() => recheck({ ...snapshot, branches: [row] }, [request], lookup)).toThrow("active public branch");
  }
});
