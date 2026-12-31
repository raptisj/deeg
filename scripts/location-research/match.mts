import { z } from "zod";
import { countryKey, greekCity, normalize } from "../../src/lib/shop-location.ts";
import type { branch } from "../shop-locations.mts";

type Branch = z.infer<typeof branch>;
const tag = z.string().max(2048).optional();
export const feature = z.strictObject({
  ref: z.string().regex(/^(node|way)\/[1-9]\d*$/),
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  name: tag, "name:el": tag, "name:en": tag, alt_name: tag,
  "addr:street": tag, "addr:housenumber": tag, "addr:city": tag, "addr:unit": tag,
  municipality: z.string().regex(/^relation\/[1-9]\d*$/).optional(),
  outline: z.string().regex(/^way\/[1-9]\d*$/).optional(),
  place: tag, shop: tag, building: tag, entrance: tag, level: tag,
});
type Feature = z.infer<typeof feature>;

const letters: Record<string, string> = {
  α:"a", β:"v", γ:"g", δ:"d", ε:"e", ζ:"z", η:"i", θ:"th", ι:"i", κ:"k", λ:"l",
  μ:"m", ν:"n", ξ:"x", ο:"o", π:"p", ρ:"r", σ:"s", ς:"s", τ:"t", υ:"y", φ:"f",
  χ:"ch", ψ:"ps", ω:"o",
};
export function latin(value: string) {
  return normalize(value).replaceAll("ου", "ou").replaceAll("αι", "ai").replaceAll("ει", "ei")
    .replace(/[α-ω]/g, c => letters[c]).replace(/[^a-z0-9]+/g, " ").trim();
}

const aliases = new Map([["alexandroupolis", "alexandroupoli"], ["livadeia", "livadia"],
  ["egaleo", "aigaleo"], ["larisa", "larissa"], ["kerkyra", "corfu"]]);

export function cityKey(city: string) {
  const name = greekCity({ city, country: "GR" }) ?? latin(city);
  return aliases.get(name) ?? name;
}

function street(value: string) {
  return latin(value).replaceAll("ay", "av").replaceAll("ey", "ef").replace(/^(odos|street|st|leoforos|leof|ave|avenue) /, "")
    .replace(/ (st|street|avenue|ave)$/, "").replace(/^ag /, "agiou ")
    .replace(/\bmp/g, "b").replace(/\bgk/g, "g").replace(/y/g, "i").replace(/ei/g, "i").replace(/ai/g, "e").replace(/ou/g, "u")
    .replace(/([a-z])\1+/g, "$1");
}

export function sameStreet(left: string, right: string) {
  if (!left || !right) return false;
  if (left === right) return true;
  // Spyridonos and Spyrou are both used for the same given name.
  if (left.replace(/^spiridonos /, "spiru ") === right.replace(/^spiridonos /, "spiru ")) return true;
  const a = left.split(" "), b = right.split(" ");
  if (a.at(-1) !== b.at(-1)) return false;
  if (a.length === 1 || b.length === 1) return true;
  return a.length === b.length && a.every((word, i) => word === b[i] ||
    (word.length <= 3 && b[i].startsWith(word)) || (b[i].length <= 3 && word.startsWith(b[i])));
}

function number(value = "") {
  return latin(value.replace(/[–—]/g, "-").replace(/-/g, " dash ")).replaceAll(" ", "");
}

export function parseAddress(address: string) {
  const parts = address.split(/\s*&\s*|\s+και\s+/iu);
  return parts.flatMap(part => {
    const match = part.trim().match(/^(.+?)\s+(\d+(?:\s*[-–—]\s*\d+)?(?:\s*\p{L}\b|\p{L})?)(.*)$/u);
    return match ? [{ street: street(match[1]), number: number(match[2]),
      complex: !!match[3].trim() || parts.length > 1 }] : [];
  });
}

export function names(f: Feature) {
  return [f.name, f["name:el"], f["name:en"], f.alt_name].flatMap(n => n?.split(";") ?? []);
}

export function business(name: string) {
  const key = latin(name.replaceAll("&", " and ")).replace(/ vivlio diskopole?io .*$/, "").replace(/ (records?|record shop|record store|vinyl store|music store|diskoi)( cd)?$/, "")
    .replaceAll(" ", "").replaceAll("y", "i").replaceAll("ch", "h");
  return key === "lotus" ? "lotos" : key;
}

const ranks = ["storefront", "entrance", "building", "address", "business", "conflict"];
export function makeMatcher(features: Feature[]) {
  const places = new Map<string, Feature[]>();
  const equivalents = new Map<string, Set<string>>();
  const streets = new Map<string, Feature[]>();
  const numbers = new Map<string, Feature[]>(), businesses = new Map<string, Feature[]>();
  function add(index: Map<string, Feature[]>, key: string, item: Feature) {
    if (!key) return;
    if (!index.has(key)) index.set(key, []);
    index.get(key)!.push(item);
  }
  for (const f of features) {
    if (f.place && ["city", "town", "suburb", "municipality"].includes(f.place)) {
      const keys = names(f).map(cityKey);
      for (const key of new Set(keys)) {
        add(places, key, f);
        equivalents.set(key, new Set([...(equivalents.get(key) ?? []), ...keys]));
      }
      continue;
    }
    if (f["addr:street"]) {
      add(numbers, number(f["addr:housenumber"]), f);
      add(streets, street(f["addr:street"]).split(" ").at(-1)!, f);
    }
    if (f.shop && ["music", "records", "media", "second_hand", "books", "antiques", "hi-fi"].includes(f.shop)) {
      for (const key of new Set(names(f).map(business))) add(businesses, key, f);
    }
  }
  return (row: Branch) => {
    const city = cityKey(row.city), addresses = parseAddress(row.address);
    const centres = places.get(city) ?? [];
    const matchesCity = (tag: string) => tag === city || equivalents.get(city)?.has(tag);
    const named = businesses.get(business(row.name)) ?? [];
    const pool = new Set([...named, ...addresses.flatMap(a => numbers.get(a.number) ?? [])]);
    const withinCity = (f: Feature, cityTag?: string) => {
      // A radius limits the search, never establishes an address or supplies a pin.
      const nearby = centres.some(p =>
        (!p.municipality || !f.municipality || p.municipality === f.municipality) &&
        Math.hypot((p.latitude - f.latitude) * 111,
        (p.longitude - f.longitude) * 87) < (p.place === "suburb" ? 3 : 7));
      return centres.length ? nearby : !!cityTag && matchesCity(cityTag);
    };
    const candidates = [];
    for (const f of pool) {
      const cityTag = f["addr:city"] && cityKey(f["addr:city"]);
      if (countryKey(row.country) !== "gr" || (!f.latitude && !f.longitude) || !withinCity(f, cityTag)) continue;
      const sameName = named.includes(f);
      const address = addresses.find(a => a.number === number(f["addr:housenumber"]) &&
        sameStreet(a.street, street(f["addr:street"] ?? "")));
      if (!address && !sameName) continue;
      const conflict = (cityTag && !matchesCity(cityTag)) ||
        (!address && f["addr:housenumber"] && f["addr:street"]);
      const kind = conflict ? "conflict" : !address ? "business" :
        sameName && f.shop === "music" && cityTag && matchesCity(cityTag) && f.ref.startsWith("node/") ? "storefront" :
        f.entrance && f.entrance !== "no" ? "entrance" : f.ref.startsWith("way/") ? "building" : "address";
      const flags = [
        !cityTag && "Check city against municipal boundary and street",
        centres.length > 1 && "Multiple places with this name",
        address && address.street !== street(f["addr:street"]!) && "Street abbreviation or variant",
        (address?.complex || f["addr:unit"] || f.level) && "Check unit, floor or intersection",
        (f.shop || f.name) && !sameName && "Other named feature at this address",
        f.outline && "Address inherited from building. Check the entrance serves this shop",
        !address && "Full address unconfirmed",
        conflict && "Address conflict",
        f.ref.startsWith("way/") && "Point inside footprint only",
      ].filter((flag): flag is string => !!flag);
      candidates.push({ kind, sameName, flags, evidence: f, url: "https://www.openstreetmap.org/" + f.ref });
    }
    candidates.sort((a, b) => Number(a.kind === "conflict") - Number(b.kind === "conflict") ||
      Number(b.sameName) - Number(a.sameName) ||
      ranks.indexOf(a.kind) - ranks.indexOf(b.kind));
    const first = candidates[0];
    const category = !first ? "unresolved" : candidates.length > 1 ? "multiple" : first.kind;
    let reason = [candidates.length > 1 && "Multiple candidates", ...first?.flags ?? [],
      "Operator confirmation pending"].filter(Boolean).join(". ");
    if (!first) {
      const streetOnly = addresses.some(a => streets.get(a.street.split(" ").at(-1)!)?.some(f =>
        sameStreet(a.street, street(f["addr:street"]!)) && withinCity(f, cityKey(f["addr:city"] ?? ""))));
      reason = streetOnly ? "Street found but no exact house number or matching shop. Check unit and spelling." :
        "No local business or numbered street match. Check primary sources and alternate spellings.";
    }
    return { category, reason, candidates };
  };
}
