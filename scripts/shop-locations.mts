import { mkdir, readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { privateShopSlug } from "../src/lib/private-shop.ts";
import { countryKey, greekCity, normalize } from "../src/lib/shop-location.ts";
import { shopCoordinates } from "../src/lib/shop-coordinates.ts";

export class RegistrationError extends Error {}

export const field = z.string().trim().min(1).max(200).regex(/^[^\p{Cc}]+$/u);
export const branch = z.strictObject({
  name: field, address: field, neighbourhood: field, city: field, country: field,
});

export const locationFields = {
  latitude: shopCoordinates.shape.latitude.nullable(),
  longitude: shopCoordinates.shape.longitude.nullable(),
  locationSource: shopCoordinates.shape.locationSource.nullable(),
  locationVerifiedAt: field.nullable(),
};

const researchRow = branch.extend({
  id: z.uuid(), slug: field, active: z.boolean(), updated_at: field, ...locationFields,
});
type ResearchRow = z.infer<typeof researchRow>;
export const registrySnapshot = z.strictObject({
  environment: z.enum(["local", "production"]),
  exportedAt: z.iso.datetime(),
  branches: z.array(researchRow),
});

export function researchExport(rows: ResearchRow[], production: boolean) {
  return {
    environment: production ? "production" : "local",
    exportedAt: new Date().toISOString(),
    branches: rows.filter(row => row.slug !== privateShopSlug).map(row => {
      const { id, slug, name, address, neighbourhood, city, country, active, updated_at,
        latitude, longitude, locationSource, locationVerifiedAt } = row;
      return { id, slug, name, address, neighbourhood, city, country, active, updated_at,
        latitude, longitude, locationSource, locationVerifiedAt };
    }),
  };
}

export function coverage(rows: ResearchRow[]) {
  const groups = new Map<string, ResearchRow[]>();
  for (const row of rows) {
    const key = JSON.stringify([countryKey(row.country), greekCity(row) ?? normalize(row.city)]);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  function counts(group: ResearchRow[]) {
    const active = group.filter(row => row.active);
    const verified = active.filter(row => row.locationVerifiedAt !== null).length;
    return { active: active.length, verified, missing: active.length - verified,
      coverage: active.length ? (100 * verified / active.length).toFixed(1) + "%" : "—",
      inactive: group.length - active.length };
  }
  return {
    total: counts(rows),
    cities: Array.from(groups.values(), group => ({
      city: group[0].city, country: group[0].country, ...counts(group),
    })).sort((a, b) => a.country.localeCompare(b.country) || a.city.localeCompare(b.city)),
  };
}

export async function saveExport(data: ReturnType<typeof researchExport>) {
  const folder = "shop-reviews/locations/" + data.environment;
  await mkdir(folder, { recursive: true });
  const path = folder + "/registry-" + data.exportedAt.replaceAll(":", "-") + ".json";
  await writeFile(path, JSON.stringify(data, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return path;
}

export async function checkExport(path: string, production: boolean, rows: ResearchRow[], ids: string[]) {
  if (!path) throw new RegistrationError("Select the original research export.");
  const data = registrySnapshot.parse(JSON.parse(await readFile(path, "utf8")));
  if (data.environment !== (production ? "production" : "local")) {
    throw new RegistrationError("Research export belongs to another environment.");
  }
  const original = new Map(data.branches.map(row => [row.id, row]));
  if (original.size !== data.branches.length) throw new RegistrationError("Repeated UUID in research export.");
  for (const id of ids) {
    const row = rows.find(candidate => candidate.id === id);
    const prior = original.get(id);
    if (!row || row.slug === privateShopSlug || !prior ||
      (["slug", "address", "city", "country", "updated_at", "active"] as const).some(key => row[key] !== prior[key])) {
      throw new RegistrationError("Missing or stale research for " + id + ". Export again and review the branch.");
    }
  }
}
