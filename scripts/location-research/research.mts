import { researchArgs, writeComparison } from "./overture.mts";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { privateShopSlug } from "../../src/lib/private-shop.ts";
import { countryKey, greekCity } from "../../src/lib/shop-location.ts";
import { coverage, registrySnapshot } from "../shop-locations.mts";
import { feature, makeMatcher } from "./match.mts";

const source = z.strictObject({ source: z.literal("greece.osm.pbf"), timestamp: z.iso.datetime() });
const root = "shop-reviews/locations";

export function readIndex(index: string) {
  const [header, ...lines] = index.trim().split("\n");
  const extract = source.parse(JSON.parse(header));
  if (!lines.length) throw Error("Empty extract");
  const features = lines.map(line => feature.parse(JSON.parse(line)));
  return { extract, match: makeMatcher(features), places: features.filter(f => f.place && ["city", "town", "suburb", "municipality"].includes(f.place)) };
}

export type Assessment = ReturnType<ReturnType<typeof makeMatcher>>;

export function flagShared(branches: Assessment[]) {
  const shared = new Map<string, Set<Assessment>>();
  for (const row of branches) for (const { evidence: f } of row.candidates) {
    const key = [f.latitude, f.longitude].join();
    if (!shared.has(key)) shared.set(key, new Set());
    shared.get(key)!.add(row);
  }
  for (const row of branches) {
    for (const { evidence: f, flags } of row.candidates) {
      if (shared.get([f.latitude, f.longitude].join())!.size > 1) {
        flags.push("Other branch at this point");
        row.category = "multiple";
        row.reason = "Check shared premises and branch identity";
      }
    }
  }
}

export function assess(input: unknown, index: string | ReturnType<typeof readIndex>, pilot: boolean) {
  const snapshot = registrySnapshot.parse(input);
  const rows = snapshot.branches.filter(row => row.slug !== privateShopSlug);
  if (new Set(rows.map(row => row.id.toLowerCase())).size !== rows.length) throw Error("Duplicate UUID");
  const { extract, match } = typeof index === "string" ? readIndex(index) : index;
  const selected = pilot ? ["ath", "skg"].flatMap(city => rows
    .filter(row => row.active && !row.locationVerifiedAt && greekCity(row) === city).slice(0, 3)) : rows;
  if (!selected.length) throw Error("No eligible branches");
  const branches = selected.map(row => {
    const skip = !row.active ? "Inactive branch" : row.locationVerifiedAt ? "Already verified" :
      countryKey(row.country) !== "gr" ? "Outside Greece. Obtain a regional extract." : null;
    const result = skip ? { category: "excluded", reason: skip, candidates: [] } : match(row);
    return { ...row, ...result };
  });
  flagShared(branches);
  return { environment: snapshot.environment, exportedAt: snapshot.exportedAt, pilot, extract,
    attribution: "© OpenStreetMap contributors · ODbL · https://www.openstreetmap.org/copyright",
    coverage: coverage(rows), branches };
}

const notes = z.strictObject({
  environment: registrySnapshot.shape.environment,
  exportedAt: registrySnapshot.shape.exportedAt,
  entries: z.array(z.strictObject({
    id: z.uuid(), address: z.string(), updated_at: z.string(), checkedAt: z.iso.date(),
    url: z.url({ protocol: /^https$/ }), note: z.string().min(1).max(2000),
  })),
});

export function attachNotes(report: ReturnType<typeof assess>, input: unknown) {
  const review = notes.parse(input);
  const entries = new Map(review.entries.map(item => [item.id, item]));
  if (review.environment !== report.environment || review.exportedAt !== report.exportedAt ||
    entries.size !== review.entries.length) throw Error("Mismatched or duplicate research notes");
  for (const note of entries.values()) {
    const row = report.branches.find(branch => branch.id === note.id);
    if (!row || row.address !== note.address || row.updated_at !== note.updated_at) {
      throw Error("Stale or unknown branch in research notes");
    }
  }
  return { ...report, branches: report.branches.map(row => ({ ...row, research: entries.get(row.id) })) };
}

export async function render(report: { branches: unknown[] }) {
  const template = await readFile(new URL("review.html", import.meta.url), "utf8");
  return template.replace("REPORT_JSON", () => JSON.stringify(report).replaceAll("<", "\\u003c"));
}

if (import.meta.main) {
  const { args, file } = researchArgs(process.argv.slice(2));
  const [path, mode, ...extra] = args;
  if (!path || extra.length || !["--pilot", "--all"].includes(mode)) {
    throw Error("Use node scripts/location-research/research.mts REGISTRY.json --pilot|--all");
  }
  const input = JSON.parse(await readFile(path, "utf8"));
  const index = readIndex(await readFile(join(root, "extracts/greece.osm.ndjson"), "utf8"));
  const assessment = assess(input, index, mode === "--pilot");
  const folder = join(root, assessment.environment, assessment.exportedAt.replaceAll(":", "-") + mode);
  await mkdir(folder, { recursive: true });
  const sidecar = await readFile(join(folder, "address-checks.json"), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  const report = attachNotes(assessment, sidecar === undefined ? {
    environment: assessment.environment, exportedAt: assessment.exportedAt, entries: [],
  } : JSON.parse(sidecar));
  const gaps = report.branches.filter(row => row.active && !row.locationVerifiedAt)
    .map(({ id, name, address, city, country, updated_at, category, reason, research }) =>
      ({ id, name, address, city, country, updated_at, category, reason, research }));
  const { branches, ...metadata } = report;
  const data = { ...report, registry: basename(path) };
  if (file) await writeComparison(data, index.places, file, folder, render);
  else {
    for (const [file, value] of Object.entries({
      "candidates.json": data, "coverage.json": { ...metadata, pending: gaps.length,
        withCandidates: branches.filter(row => row.candidates.length).length },
      "unresolved.json": { ...metadata, gaps },
    })) await writeFile(join(folder, file), JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
    await writeFile(join(folder, "review.html"), await render(data), { mode: 0o600 });
    console.table(report.coverage.cities);
    console.log("Review", branches.length, "branches in", join(folder, "review.html"));
  }
}
