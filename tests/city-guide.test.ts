import { expect, test } from "vitest";
import { cityGuides, otherCityShops } from "../src/lib/city-guide";

const shop = { name: "One", slug: "one", city: "Athens", country: "GR", address: "1 Road",
  neighbourhood: "Centre", contacts: {} };
const second = { ...shop, slug: "two", city: "Αθήνα", country: "Ελλάδα", neighbourhood: "CENTRE" };
const third = { ...shop, slug: "three", city: "Athina", country: "Greece", neighbourhood: "Hill" };
const abroad = { ...shop, slug: "abroad", country: "USA" };
const similar = { ...shop, slug: "similar", city: "New Athens" };
const all = [shop, abroad, similar, third, second];

test("all qualifying cities get guides, including matching names in distinct countries", () => {
  const others = [1, 2, 3].map(i => ({ ...abroad, slug: "abroad-" + i }));
  const guides = cityGuides([...all.filter(b => b !== abroad), ...others]);
  expect(guides.map(g => g.path)).toEqual(["/discover/cities/athens-gr", "/discover/cities/athens-usa"]);
  expect(guides[0].branches).toEqual([shop, third, second]);
  expect(guides[1].branches).toEqual(others);
  expect(cityGuides(all.slice(0, -1))).toEqual([]);
});

test("supports multiword and non-Latin names and keeps city and country boundaries distinct", () => {
  const places = [["New York", "US"], ["New", "York US"], ["東京", "日本"], ["A/B", "C"]];
  const rows = places.flatMap(([city, country]) => [1, 2, 3].map(i =>
    ({ ...shop, city, country, slug: city + i })));
  const guides = cityGuides(rows);
  expect(guides).toHaveLength(4);
  expect(guides.map(g => g.path)).toContain("/discover/cities/new-york-us");
  for (const guide of guides) {
    expect(guide.path.split("/")).toHaveLength(4);
    expect(decodeURIComponent(guide.path.split("/").at(-1)!)).toBe(guide.slug);
  }
});

test("suggestions include other neighbourhoods and exclude the current shop", () => {
  expect(otherCityShops(shop, all)).toEqual({ place: "Athens", branches: [second, third] });
  expect(otherCityShops(third, all)).toEqual({ place: "Athens", branches: [shop, second] });
  expect(otherCityShops(abroad, all).branches).toEqual([]);
  expect(otherCityShops(similar, all).branches).toEqual([]);
});

test("a full neighbourhood still leaves room for a different area and every shop is reachable", () => {
  const local = [1, 2, 3].map(i => ({ ...shop, slug: "local-" + i }));
  const { branches } = otherCityShops(shop, [...local, ...all]);
  expect(branches).toEqual([local[0], local[1], third, local[2], second]);
});
