import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createReadStream } from "node:fs";
import { createInterface } from "node:readline";
import { z } from "zod";
import { countryKey } from "../../src/lib/shop-location.ts";
import { business, cityKey, feature, names, parseAddress, sameStreet } from "./match.mts";
import type { Assessment } from "./research.mts";

const text = z.string().max(4096);
const point = z.strictObject({
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
});
type Point = z.infer<typeof point>;
const metadata = z.strictObject({
  release: z.string().regex(/^\d{4}-\d{2}-\d{2}\.\d+$/), rows: z.number().int().positive(),
  bounds: z.strictObject({ xmin: z.number(), xmax: z.number(), ymin: z.number(), ymax: z.number() }),
});
export const placeSchema = point.extend({
  id: z.uuid(), name: text, aliases: z.array(text), street: text.nullable(), city: text.nullable(),
  category: text.nullable(), status: z.enum(["open", "temporarily_closed", "permanently_closed"]).nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  sources: z.array(z.strictObject({ dataset: text, license: text, updated: text.nullable() })),
}).refine(p => p.latitude !== 0 || p.longitude !== 0);
type Place = z.infer<typeof placeSchema>;
type Row = Assessment & { name: string; address: string; city: string; country: string };

// Distances are for comparing evidence, never for snapping a point to an address.
function metres(a: Point, b: Point) {
  const rad = Math.PI / 180;
  return Math.hypot((a.latitude - b.latitude) * rad,
    (a.longitude - b.longitude) * rad * Math.cos((a.latitude + b.latitude) * rad / 2)) * 6371000;
}

function nameKey(name: string) {
  return business(name.replace(/ [’']n[’'] /gi, " and ").split(/\s+-\s+|,/)[0].replace(/\s+(records shop|recordstore|record store cafe bar)$/i, ""));
}

function addressParts(value: string) {
  return value.split(",").flatMap(part => parseAddress(part.trim().replace(/^(\d+[a-z]?)\s+(.+)$/i, "$2 $1")));
}

function spellingVariant(a: string, b: string) {
  // Permit one changed character only for a named shop at the same house number.
  const x = a.split(" ").at(-1)!, y = b.split(" ").at(-1)!;
  return x.length >= 7 && x.length === y.length && [...x].filter((c,i) => c !== y[i]).length === 1;
}

export function prepareComparison(row: Row, places: z.infer<typeof feature>[]) {
  const city = cityKey(row.city);
  const centres = places.filter(f => names(f).some(n => cityKey(n) === city));
  const cities = new Set([city, ...centres.flatMap(f => names(f).map(cityKey))]);
  const key = nameKey(row.name);
  const addresses = addressParts(row.address);
  const baseline = row.candidates.filter(c => c.kind !== "conflict");
  const hits = new Map<string, NonNullable<ReturnType<typeof evaluate>>>();
  function evaluate(p: Place) {
    const locality = !!p.city && cities.has(cityKey(p.city));
    const near = centres.some(f => metres(f, p) < (f.place === "suburb" ? 3500 : 8000));
    if (!near && !locality) return;
    const label = [p.name, ...p.aliases].map(nameKey);
    const sameName = !!key && label.includes(key);
    const music = /music|record|vinyl|dvd/.test(p.category ?? "");
    const variant = key.length >= 5 && label.some(n => n.length >= 5 && (key.startsWith(n) || n.startsWith(key)));
    const parts = addressParts(p.street ?? "");
    const address = addresses.find(a => parts.some(b => a.number === b.number &&
      (sameStreet(a.street,b.street) || a.street === b.street.split(" ").reverse().join(" "))));
    if (!(sameName || variant) || (!music && !address)) return;
    const spelling = !address && sameName && locality && addresses.some(a => parts.some(b =>
      a.number === b.number && spellingVariant(a.street,b.street)));
    const flags: string[] = [];
    if (!sameName) flags.push("Check trading name");
    if (!locality) flags.push("Check locality");
    if (spelling) flags.push("Verify street spelling");
    else if (!address) flags.push(parts.length ? "Street or number differs" : "No numbered address");
    if (parts.length > 1) flags.push("Multiple addresses on one feature");
    if (address?.complex || /,.*(floor|basement|unit|suite)/i.test(row.address)) flags.push("Verify floor, unit or intersection");
    if (centres.length > 1) flags.push("Multiple places with this name");
    if (centres.length && !near) flags.push("Outside city search radius");
    if (p.status && p.status !== "open") flags.push(p.status);
    if (p.confidence !== null && p.confidence < 0.5) flags.push("Low existence confidence");
    const usableLicense = p.sources.length && p.sources.every(s => ["CDLA-Permissive-2.0", "Apache-2.0", "CC0-1.0"].includes(s.license));
    if (!usableLicense) flags.push("Check source licence");
    const distances = baseline.map(c => ({ ref: c.evidence.ref, metres: Math.round(metres(p, c.evidence)) }))
      .sort((a,b) => a.metres - b.metres);
    const closest = distances[0]?.metres;
    if (closest !== undefined && closest > 100) flags.push("Over 100 m from all non-conflicting OSM points");
    const blocked = !usableLicense || p.confidence === 0 || !!p.status && p.status !== "open" ||
      !!centres.length && !near;
    const conflicting = (!address && !spelling && !!parts.length) || (closest !== undefined && closest > 100);
    const kind = blocked ? "withheld" : conflicting ? "conflict" :
      sameName && address && locality ? "name and address" : "check identity";
    return { kind, sameName, addressMatch: !!address, locality, flags, distances, evidence: p,
      url: "https://explore.overturemaps.org/#19/" + p.latitude + "/" + p.longitude };
  }
  return {
    add(p: Place) {
      if (row.category === "excluded" || countryKey(row.country) !== "gr") return;
      const hit = evaluate(p);
      if (!hit) return;
      const prev = hits.get(p.id);
      if (!prev || (hit.addressMatch && !prev.addressMatch)) hits.set(p.id, hit);
    },
    finish() {
      const results = [...hits.values()];
      const priority = ["name and address", "check identity", "conflict", "withheld"];
      results.sort((a,b) => priority.indexOf(a.kind) - priority.indexOf(b.kind));
      const viable = results.filter(hit => hit.kind !== "withheld" && hit.kind !== "conflict");
      const hasOSM = row.candidates.length > 0;
      const nearest = viable.flatMap(hit => hit.distances.map(d => d.metres));
      const outcome = row.category === "excluded" ? "excluded" :
        !viable.length ? results.length ? "disagreement or withheld" : hasOSM ? "OSM only" : "unresolved" :
        !hasOSM ? "new lead" : !nearest.length ? "check OSM conflict" :
        Math.min(...nearest) <= 30 ? "within 30 m" : "31–100 m";
      return { outcome, hasOSM, results, multiple: results.length > 1 };
    },
  };
}

export async function compare(rows: Row[], places: z.infer<typeof feature>[], file: string) {
  const reviews = rows.map(row => prepareComparison(row, places));
  const lines = createInterface({ input: createReadStream(file), crlfDelay: Infinity });
  let release: z.infer<typeof metadata> | undefined;
  let processed = 0;
  // Only test against relevant names or music categories after validating the regional feed.
  const keys = new Map<string, Set<number>>();
  rows.forEach((row,i) => {
    const key = nameKey(row.name).slice(0,5);
    if (!keys.has(key)) keys.set(key,new Set());
    keys.get(key)!.add(i);
  });
  for await (const line of lines) {
    if (!release) { release = metadata.parse(JSON.parse(line)); continue; }
    const p = placeSchema.parse(JSON.parse(line));
    processed++;
    if (/music|record|vinyl|dvd/.test(p.category ?? "")) {
      for (const review of reviews) review.add(p);
    } else {
      for (const label of [p.name,...p.aliases]) {
        for (const i of keys.get(nameKey(label).slice(0,5)) ?? []) reviews[i].add(p);
      }
    }
  }
  if (!release || !processed) throw Error("Empty Places extract");
  return { ...release, processed, comparisons: reviews.map(r => r.finish()) };
}

export function researchArgs(args: string[]) {
  const pos = args.indexOf("--places");
  if (pos < 0) return { args };
  if (pos !== args.length - 2 || !args[pos+1]) throw Error("Append --places PLACES.ndjson");
  return { args: args.slice(0,pos), file: args[pos+1] };
}

export async function writeComparison(
  report: { branches: Row[] }, places: z.infer<typeof feature>[], file: string, folder: string,
  render: (report: { branches: unknown[] }) => Promise<string>,
) {
  const { comparisons, ...metadata } = await compare(report.branches, places, file);
  const counts: Record<string, number> = {};
  const claimed = new Map<string, number>();
  for (const comparison of comparisons) {
    for (const hit of comparison.results) {
      claimed.set(hit.evidence.id, (claimed.get(hit.evidence.id) ?? 0) + 1);
    }
  }
  const lines = ["# Overture Places comparison", "", "Overture release " + metadata.release +
    ". Distances are to the nearest non-conflicting OSM candidate. All decisions remain pending.", "",
    "| Branch | Address | OSM points | Comparison | Overture evidence |", "|---|---|---:|---|---|"];
  const branches = report.branches.map((row,i) => {
    const comparison = comparisons[i];
    const { outcome, results } = comparison;
    counts[outcome] = (counts[outcome] ?? 0) + 1;
    const added = results.map(hit => {
      const p = hit.evidence;
      if (comparison.multiple) hit.flags.push("Compare all Overture alternatives");
      if (claimed.get(p.id)! > 1) hit.flags.push("Same Overture feature found for more than one branch");
      return { kind: "Overture · " + hit.kind, provider: "overture", flags: hit.flags, url: hit.url,
        blocked: hit.kind === "withheld" || hit.kind === "conflict", distances: hit.distances,
        evidence: { ...p, ref: p.id, "addr:street": p.street, "addr:city": p.city } };
    });
    const details = results.map(hit => {
      const distance = hit.distances[0]?.metres;
      return "[" + hit.kind + "](" + hit.url + ")" + (distance == null ? "" : " " + distance + " m") +
        (hit.flags.length ? " (" + hit.flags.join(", ") + ")" : "");
    }).join(" · ");
    lines.push("| " + [row.name, row.address + ", " + row.city, row.candidates.length, outcome, details || "—"]
      .map(value => String(value).replaceAll("|","\\|")).join(" | ") + " |");
    const reason = results.length ? "Compare all sources and confirm the exact entrance. " +
      (row.candidates.length ? "OSM review — " + row.reason : "No OSM candidate.") : row.reason;
    return { ...row, reason, comparison, category: outcome, candidates: [...row.candidates, ...added] };
  });
  const overture = { ...metadata, counts, attribution: "Overture Maps Foundation · https://docs.overturemaps.org/attribution/" };
  const data = { ...report, branches, overture };
  lines.push("", "© OpenStreetMap contributors · ODbL · https://www.openstreetmap.org/copyright", overture.attribution);
  for (const [name, content] of Object.entries({
    "comparison.json": JSON.stringify(data, null, 2) + "\n",
    "comparison.md": lines.join("\n") + "\n",
    "review-3b.html": await render(data),
  })) await writeFile(join(folder, name), content, { mode: 0o600 });
  console.log(join(folder, "review-3b.html"), counts);
}
