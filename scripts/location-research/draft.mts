import { researchArgs, writeComparison } from "./overture.mts";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { z } from "zod";
import { contacts } from "../../src/lib/shop-links.mjs";
import { countryKey, greekCity, normalize } from "../../src/lib/shop-location.ts";
import { branch, registrySnapshot } from "../shop-locations.mts";
import { flagShared, readIndex, render } from "./research.mts";

const registrations = z.array(branch.extend(contacts.shape)).min(1).max(100);
const references = z.array(branch.extend({
  url: z.url({ protocol: /^https$/ }), note: z.string().max(2000),
}));

function identity(row: z.infer<typeof branch>, key: "name" | "address") {
  const clean = (s: string) => normalize(s).replace(/[^\p{L}\p{N}]/gu, "");
  return JSON.stringify([countryKey(row.country), greekCity(row) ?? clean(row.city), clean(row[key])]);
}

export function assessDraft(input: unknown, snapshots: unknown[], index: string | ReturnType<typeof readIndex>, evidence: unknown = []) {
  const entries = registrations.parse(input);
  const registries = registrySnapshot.array().min(1).parse(snapshots);
  const sources = references.parse(evidence);
  const { extract, match } = typeof index === "string" ? readIndex(index) : index;
  const branches = entries.map((registration, i) => {
    const details = branch.strip().parse(registration);
    const research = sources.find(item => branch.keyof().options.every(k => details[k] === item[k]));
    const overlaps = (other: z.infer<typeof branch>) => (["name", "address"] as const)
      .some(key => identity(details, key) === identity(other, key));
    const conflicts: string[] = registries.filter(db => db.branches.some(overlaps)).map(db => db.environment);
    if (entries.some((other, j) => i !== j && overlaps(other))) conflicts.push("draft");
    const result = conflicts.length
      ? { category: "excluded", reason: "Check existing name or address in " + conflicts.join(", "), candidates: [] }
      : match(details);
    return { ...details, rowNumber: i + 1, registration, research, ...result };
  });
  flagShared(branches);
  return { environment: "draft", extract, branches,
    comparedWith: registries.map(({ environment, exportedAt }) => ({ environment, exportedAt })),
    attribution: "© OpenStreetMap contributors · ODbL · https://www.openstreetmap.org/copyright" };
}

if (import.meta.main) {
  const { args, file } = researchArgs(process.argv.slice(2));
  const [draft, ...paths] = args;
  if (!draft || !paths.length) throw Error("Use draft.mts REGISTRATIONS.json REGISTRY.json [REGISTRY.json ...]");
  const root = "shop-reviews/locations";
  const batch = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/i).parse(basename(draft, ".json"));
  const folder = join(root, "drafts", batch);
  const read = async (file: string): Promise<unknown> => JSON.parse(await readFile(file, "utf8"));
  const notes = await read(join(folder, "address-checks.json")).catch(error => {
    if (error.code !== "ENOENT") throw error;
  });
  const index = readIndex(await readFile(join(root, "extracts/greece.osm.ndjson"), "utf8"));
  const result = assessDraft(await read(draft), await Promise.all(paths.map(read)), index, notes);
  const report = { ...result, draft: basename(draft), exportedAt: new Date().toISOString() };
  const { branches, ...metadata } = report;
  await mkdir(folder, { recursive: true });
  const gaps = branches.filter(row => !row.candidates.length);
  const summary = { ...metadata, total: branches.length, cities: new Set(branches.map(r => r.city)).size,
    withCandidates: branches.length - gaps.length, excluded: gaps.filter(r => r.category === "excluded").length };
  if (file) await writeComparison(report, index.places, file, folder, render);
  else {
    for (const [file, value] of Object.entries({
      "candidates.json": report, "coverage.json": summary, "unresolved.json": { ...metadata, gaps },
    })) await writeFile(join(folder, file), JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
    await writeFile(join(folder, "review.html"), await render(report), { mode: 0o600 });
    console.log(summary, join(folder, "review.html"));
  }
}
