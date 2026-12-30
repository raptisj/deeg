import type { PublicBranch } from "./shops";
import { countryKey, greekCity, normalize } from "./shop-location";

// Keep the last hyphen as the country boundary. Escape punctuation so distinct
// registry names cannot collapse into one guide or introduce URL delimiters.
function part(value: string, space: string) {
  return normalize(value.trim()).replace(/\s+/gu, " ").replace(/[^\p{L}\p{N}]/gu,
    char => char === " " ? space : "~" + char.codePointAt(0)!.toString(16) + "~");
}

function location(branch: PublicBranch) {
  const alias = greekCity(branch);
  const name = alias === "ath" ? "Athens" : alias === "skg" ? "Thessaloniki" : branch.city;
  const country = countryKey(branch.country);
  const slug = part(name, "-") + "-" + part(country, "_");
  return { slug, name, country: country === "gr" ? "Greece" : branch.country,
    path: "/discover/cities/" + encodeURIComponent(slug) };
}

// Only pass the public directory projection, never a listener's shop list.
export function cityGuides(directory: PublicBranch[]) {
  const groups = new Map<string, ReturnType<typeof location> & { branches: PublicBranch[] }>();
  for (const branch of directory) {
    const city = location(branch);
    const group = groups.get(city.slug);
    if (group) group.branches.push(branch);
    else groups.set(city.slug, { ...city, branches: [branch] });
  }
  return [...groups.values()].filter(group => group.branches.length >= 3)
    .sort((a, b) => a.name.localeCompare(b.name, "en") || a.country.localeCompare(b.country, "en"));
}

export function otherCityShops(branch: PublicBranch, directory: PublicBranch[]) {
  const { slug, name } = location(branch);
  const area = normalize(branch.neighbourhood);
  const local: PublicBranch[] = [];
  const others: PublicBranch[] = [];
  for (const shop of directory) {
    if (shop.slug === branch.slug || location(shop).slug !== slug) continue;
    if (normalize(shop.neighbourhood) === area) local.push(shop);
    else others.push(shop);
  }
  // Keep a place in the first three for a different neighbourhood when possible.
  const branches = [...local.slice(0, 2), ...others.slice(0, 1), ...local.slice(2), ...others.slice(1)];
  return { place: name, branches };
}

export function walkingRoute(from: PublicBranch, to: PublicBranch) {
  function address(shop: PublicBranch) {
    const { name, country } = location(shop);
    return [shop.address, name, country].join(", ");
  }
  return "https://www.google.com/maps/dir/?" + new URLSearchParams({
    api: "1", origin: address(from), destination: address(to), travelmode: "walking",
  });
}
