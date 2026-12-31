import { readFile } from "node:fs/promises";
import { z } from "zod";
import { privateShopSlug } from "../../src/lib/private-shop.ts";
import { branch, registrySnapshot } from "../shop-locations.mts";
import { compare } from "./overture.mts";
import { flagShared, readIndex } from "./research.mts";

// Only the identity and proposed listing can influence an independent lookup.
const requests = z.array(branch.partial().extend({ id: z.uuid().toLowerCase() })).min(1).max(100);

export function recheck(snapshot: unknown, input: unknown, index: ReturnType<typeof readIndex>) {
  const { environment, exportedAt, branches } = registrySnapshot.parse(snapshot);
  const registry = new Map(branches.map(row => [row.id.toLowerCase(), row]));
  if (registry.size !== branches.length) throw Error("Duplicate UUID in registry");
  const seen = new Set<string>();
  const rows = requests.parse(input).map(({ id, ...changes }) => {
    if (seen.has(id)) throw Error("Duplicate UUID in recheck");
    seen.add(id);
    const row = registry.get(id);
    if (!row?.active || row.slug === privateShopSlug) throw Error("Expected an active public branch in this export");
    const current = branch.strip().parse(row);
    const target = { ...current, ...changes };
    return { id, current, ...target, ...index.match(target) };
  });
  flagShared(rows);
  return { environment, exportedAt, extract: index.extract, rows };
}

if (import.meta.main) {
  const [snapshot, requestsFile, places, ...extra] = process.argv.slice(2);
  if (!snapshot || !requestsFile || !places || extra.length) {
    throw Error("Use recheck.mts REGISTRY.json REQUESTS.json PLACES.ndjson");
  }
  const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, "utf8"));
  const index = readIndex(await readFile("shop-reviews/locations/extracts/greece.osm.ndjson", "utf8"));
  const { rows, ...metadata } = recheck(await read(snapshot), await read(requestsFile), index);
  const { comparisons, ...overture } = await compare(rows, index.places, places);
  console.log(JSON.stringify({ ...metadata, overture,
    branches: rows.map((row, i) => ({ ...row, comparison: comparisons[i] })) }, null, 2));
}
