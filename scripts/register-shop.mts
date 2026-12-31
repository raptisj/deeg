import { shopCoordinates, type ShopCoordinates } from "../src/lib/shop-coordinates.ts";
import { normalize, countryKey, greekCity } from "../src/lib/shop-location.ts";
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { contacts, links } from "../src/lib/shop-links.mjs";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import pg from "pg";
import { productionConnection, verifyProductionSession } from "./production-db.mjs";
import { z } from "zod";

import {
  branch, checkExport, coverage, field, locationFields, RegistrationError, researchExport, saveExport,
} from "./shop-locations.mts";

type Branch = z.infer<typeof branch>;
type Registered = Branch & { id: string; slug: string; active: boolean };

const greek: Record<string, string> = {
  α: "a", β: "v", γ: "g", δ: "d", ε: "e", ζ: "z", η: "i", θ: "th",
  ι: "i", κ: "k", λ: "l", μ: "m", ν: "n", ξ: "x", ο: "o", π: "p",
  ρ: "r", σ: "s", ς: "s", τ: "t", υ: "y", φ: "f", χ: "ch", ψ: "ps", ω: "o",
};

function slugPart(value: string) {
  return normalize(value).replace(/ου/g, "ou").replace(/αι/g, "ai")
    .replace(/[α-ω]/g, letter => greek[letter])
    .replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function cityKey(branch: Branch) {
  return greekCity(branch) ?? slugPart(branch.city);
}

export function planRegistration(data: Branch, rows: Registered[]) {
  const city = cityKey(data);
  const sameAddress = rows.filter(row => countryKey(row.country) === countryKey(data.country)
    && cityKey(row) === city && normalize(row.address) === normalize(data.address));
  if (sameAddress.length) {
    const [existing] = sameAddress;
    if (sameAddress.length !== 1 || required.some(key => existing[key] !== data[key])) {
      throw new RegistrationError("Conflicting address. Review the existing branch.");
    }
    return { slug: existing.slug, existingId: existing.id };
  }

  const name = slugPart(data.name);
  if (!name || !city) throw new RegistrationError("Use Greek or Latin characters for the shop and city names.");
  const taken = new Set(rows.map(row => row.slug));
  const base = name + "-" + city;
  let slug = base;
  if (taken.has(base)) {
    const area = slugPart(data.neighbourhood);
    const prefix = area ? base + "-" + area : base;
    slug = prefix;
    for (let n = 2; taken.has(slug); n++) slug = prefix + "-" + n;
  }
  if (slug.length > 200) throw new RegistrationError("Generated slug exceeds 200 characters. Shorten the shop or location name.");
  return { slug };
}

const required = branch.keyof().options;
const optional = contacts.keyof().options;
const platforms = Object.keys(links) as (keyof typeof links)[];
const fields = [...required, ...optional];
const details = branch.extend(contacts.shape);
const patch = details.partial().extend({ id: z.uuid().toLowerCase() });
const coordinatePatch = shopCoordinates.safeExtend({ id: patch.shape.id });
const entry = z.union([details, patch, shopCoordinates.safeExtend(details.shape), shopCoordinates.safeExtend(patch.shape)]);
const batch = z.array(entry).min(1).max(100).refine(items => {
  const ids = items.flatMap(item => "id" in item ? [item.id] : []);
  return new Set(ids).size === ids.length;
}, "Unknown or repeated shop UUID.");
const stored = branch.extend({
  id: z.uuid(), slug: field, active: z.boolean(), updated_at: field, verified_at: field.nullable(),
  ...locationFields, phone: contacts.shape.phone, email: contacts.shape.email,
  links: contacts.omit({ phone: true, email: true }),
});
type Details = z.infer<typeof details>;
type RecordRow = Omit<z.infer<typeof stored>, "links"> & Details;
type Action = "register" | "update" | "activate" | "deactivate" | "verify";
type Change = { action: Action | "location"; location?: ShopCoordinates | null; id: string; slug: string; data: Details; before?: RecordRow };

export function parseImport(input: unknown) {
  return batch.parse(Array.isArray(input) ? input : [input]);
}

async function registry(client: pg.PoolClient) {
  const result = await client.query(`
    SELECT s.id, s.slug, s.name, s.address, s.neighbourhood, s.city, s.country, s.active,
      s.latitude, s.longitude, s.location_source AS "locationSource", s.location_verified_at::text AS "locationVerifiedAt",
      s.phone, s.email, s.updated_at::text, s.verified_at::text,
      coalesce((SELECT jsonb_object_agg(platform, url) FROM public.shop_links WHERE shop_id=s.id), '{}') AS links
    FROM public.shops s ORDER BY s.name, s.address, s.id`);
  return stored.array().parse(result.rows).map(({ links, ...shop }) => ({ ...shop, ...links }));
}

function sameLocation(row: RecordRow, point: ShopCoordinates | null) {
  return row.latitude === (point?.latitude ?? null) && row.longitude === (point?.longitude ?? null)
    && row.locationSource === (point?.locationSource ?? null);
}

function values(row: Details) {
  return details.parse(Object.fromEntries(fields.map(key => [key, row[key] ?? null])));
}

function update(row: RecordRow, data: Details, rows: Registered[], point?: ShopCoordinates | null): Change | undefined {
  const edited = fields.some(key => (data[key] ?? null) !== (row[key] ?? null));
  if (edited && planRegistration(data, rows.filter(other => other.id !== row.id)).existingId) {
    throw new RegistrationError("Conflicting branch.");
  }
  const moved = data.address !== row.address || data.city !== row.city || data.country !== row.country;
  let location = point;
  if (moved) location ??= null;
  else if (location !== undefined && sameLocation(row, location)) location = undefined;
  if (!edited && location === undefined) return;
  return { action: edited ? "update" : "location", id: row.id, slug: row.slug, before: row, data, location };
}

function registration(data: Details, rows: RecordRow[], location?: ShopCoordinates): Change | undefined {
  const { existingId, slug } = planRegistration(data, rows);
  if (existingId) {
    const old = rows.find(row => row.id === existingId)!;
    if (location && !sameLocation(old, location)) throw new RegistrationError("Supply the existing UUID to edit a location.");
    if (optional.some(key => data[key] != null && data[key] !== old[key])) {
      throw new RegistrationError("Branch already exists. Supply its UUID to edit contacts.");
    }
    return;
  }
  return { action: "register", id: randomUUID(), slug, data, location };
}

export function prepareImport(input: unknown, rows: RecordRow[]) {
  return planImport(parseImport(input), rows);
}

function planImport(items: z.infer<typeof batch>, rows: RecordRow[]) {
  const planned = [...rows];
  const changes: Change[] = [];

  for (const item of items) {
    const point = "latitude" in item ? {
      latitude: item.latitude, longitude: item.longitude, locationSource: item.locationSource,
    } : undefined;
    let change: Change | undefined;
    if ("id" in item) {
      const row = rows.find(row => row.id === item.id);
      if (!row) throw new RegistrationError("Unknown or repeated shop UUID.");
      const data = values(row);
      for (const key of fields) {
        const value = item[key];
        if (value != null) data[key] = value;
      }
      change = update(row, data, planned, point);
    } else {
      change = registration(values(item), planned, point);
    }
    if (!change) continue;
    changes.push(change);
    if (change.before) {
      const index = planned.findIndex(row => row.id === change.id);
      planned[index] = { ...change.before, ...change.data, ...change.location };
    } else {
      planned.push({ ...change.data, id: change.id, slug: change.slug, active: true, updated_at: "", verified_at: null,
        latitude: null, longitude: null, locationSource: null, locationVerifiedAt: null, ...point });
    }
  }
  return changes;
}

async function writeLocation(client: pg.PoolClient, id: string, location: ShopCoordinates | null) {
  await client.query(`UPDATE public.shops SET latitude=$2, longitude=$3, location_source=$4,
    location_verified_at=CASE WHEN $4::text IS NULL THEN NULL ELSE now() END, updated_at=now()
    WHERE id=$1`, [id, location?.latitude ?? null, location?.longitude ?? null, location?.locationSource ?? null]);
}

async function writeDetails(client: pg.PoolClient, change: Change) {
  const { id, slug, action, data } = change;
  if (action === "activate" || action === "deactivate") {
    await client.query("UPDATE public.shops SET active=$2, updated_at=now() WHERE id=$1", [id, action === "activate"]);
    return;
  }
  const params = [id, data.name, data.address, data.neighbourhood, data.city, data.country, data.phone, data.email];
  if (action === "register") {
    await client.query(`INSERT INTO public.shops
      (id,name,address,neighbourhood,city,country,phone,email,slug,verified_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,now())`, [...params, slug]);
  } else if (action === "verify") {
    await client.query("UPDATE public.shops SET verified_at=now() WHERE id=$1", [id]);
  } else {
    await client.query(`UPDATE public.shops SET name=$2,address=$3,neighbourhood=$4,city=$5,country=$6,
      phone=$7,email=$8,updated_at=now(),verified_at=now() WHERE id=$1`, params);
  }
  for (const key of platforms) {
    const url = data[key];
    if (url) {
      await client.query(`INSERT INTO public.shop_links (shop_id,platform,url,verified_at) VALUES ($1,$2,$3,now())
        ON CONFLICT (shop_id,platform) DO UPDATE SET url=excluded.url,verified_at=now()`, [id, key, url]);
    } else if (change.before?.[key]) {
      await client.query("DELETE FROM public.shop_links WHERE shop_id=$1 AND platform=$2", [id, key]);
    }
  }
}

async function save(client: pg.PoolClient, snapshot: RecordRow[], changes: Change[]) {
  if (!changes.length) return;
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    await client.query("LOCK TABLE public.shops, public.shop_links IN SHARE ROW EXCLUSIVE MODE");
    if (!isDeepStrictEqual(snapshot, await registry(client))) {
      throw new RegistrationError("The registry changed. Review the current data and try again.");
    }
    for (const change of changes) {
      if (change.action !== "location") await writeDetails(client, change);
      if (change.location !== undefined) await writeLocation(client, change.id, change.location);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function registerShop(client: pg.PoolClient, input: unknown, confirmedSlug: string,
  coordinates?: ShopCoordinates) {
  const location = shopCoordinates.optional().parse(coordinates);
  const data = details.parse(input);
  const rows = await registry(client);
  const change = registration(data, rows, location);
  const id = change?.id ?? rows.find(row => row.slug === confirmedSlug)?.id;
  if (!id || planRegistration(data, rows).slug !== confirmedSlug) throw new RegistrationError("The registry changed.");
  if (change) await save(client, rows, [change]);
  return { id, created: !!change };
}

// A reviewed location may accompany a move in the same transaction.
export async function verifyShopLocation(client: pg.PoolClient, target: unknown, coordinates: unknown) {
  const { updatedAt, ...item } = patch.extend({ updatedAt: field }).parse(target);
  const location = shopCoordinates.parse(coordinates);
  const rows = await registry(client);
  const row = rows.find(candidate => candidate.id === item.id);
  if (!row || row.updated_at !== updatedAt) throw new RegistrationError("The registry changed.");
  await save(client, rows, prepareImport({ ...item, ...location }, rows));
}

type Prompt = { question: (message: string) => Promise<string> };

async function readFileEntries(path: string) {
  const file = await readFile(path, "utf8");
  if (file.length > 1_000_000) throw new RegistrationError("Import exceeds one million characters.");
  return JSON.parse(file) as unknown;
}

async function manual(prompt: Prompt, rows: RecordRow[], action: Action, quick: boolean) {
  console.log("Check for alternate spellings and inactive branches first.");
  console.table(rows.map(({ id, slug, name, address, city, active, verified_at, locationVerifiedAt }) =>
    ({ id, slug, name, address, city, active, verified_at, locationVerifiedAt })));
  let row: RecordRow | undefined;
  if (action !== "register") {
    const target = (await prompt.question("Shop UUID or slug: ")).trim();
    row = rows.find(item => item.id === target) ?? rows.find(item => item.slug === target);
    if (!row) throw new RegistrationError("Unknown branch.");
    if (action !== "update") {
      if (action !== "verify" && row.active === (action === "activate")) return [];
      return [{ action, id: row.id, slug: row.slug, before: row, data: values(row),
        location: action === "activate" ? null : undefined }];
    }
    console.log("Enter keeps the current value. Type - to clear an optional field.");
  }
  const input: Record<string, unknown> = row ? values(row) : {};
  for (const key of quick ? required : fields) {
    const answer = (await prompt.question(key + (row ? " [" + (row[key] ?? "—") + "]" : "") + ": ")).trim();
    if (answer) input[key] = answer === "-" && !required.some(field => field === key) ? null : answer;
  }
  const data = details.parse(input);
  const point = quick ? undefined : await manualLocation(prompt, row);
  const change = row ? update(row, data, rows, point) : registration(data, rows, point ?? undefined);
  if (!row && !change) console.log("Already registered", planRegistration(data, rows).existingId);
  return change ? [change] : [];
}

function describeLocation(row: Partial<ShopCoordinates> | RecordRow) {
  return row.latitude == null ? "none" : [row.latitude, row.longitude, row.locationSource].join(", ");
}

async function manualLocation(prompt: Prompt, row?: RecordRow) {
  const answer = (await prompt.question(row
    ? "Latitude [" + describeLocation(row) + "] (Enter keeps unless moved, - removes): "
    : "Verified latitude (Enter skips): ")).trim();
  if (!answer) return;
  if (row && answer === "-") return null;
  const decimal = z.string().trim().regex(/^[+-]?(?:\d+\.?\d*|\.\d+)$/).transform(Number);
  return shopCoordinates.parse({
    latitude: decimal.parse(answer),
    longitude: decimal.parse(await prompt.question("Longitude: ")),
    locationSource: (await prompt.question("Source (openstreetmap, overture, official_website, manual): ")).trim(),
  });
}

function preview(change: Change) {
  const { action, slug, id, data, before } = change;
  console.log(action, slug, id);
  if (change.location !== undefined) {
    console.table([{ name: data.name, address: data.address, city: data.city, country: data.country,
      from: before ? describeLocation(before) : "none",
      to: change.location ? describeLocation(change.location) : "remove pin" }]);
    if (action === "location") return;
  }
  if (action === "activate" || action === "deactivate") {
    console.table([{ name: data.name, address: data.address, active: action === "activate" }]);
    return;
  }
  if (action === "update" && before) {
    console.table(fields.filter(key => (data[key] ?? null) !== (before[key] ?? null))
      .map(key => ({ field: key, from: before[key] ?? "—", to: data[key] ?? "—" })));
  }
  console.table([values(data)]);
  console.log("Confirm only after checking the full branch and its public links. This records verification today.");
}

async function reviewImport(input: unknown, rows: RecordRow[], prompt: Prompt,
  production: boolean, coordinatesOnly = false) {
  const items = parseImport(input);
  const ids = items.flatMap(item => "id" in item && "latitude" in item ? [item.id] : []);
  if (coordinatesOnly && !coordinatePatch.array().safeParse(items).success) {
    throw new RegistrationError("Provide only id, latitude, longitude and locationSource for each branch.");
  }
  const changes = planImport(items, rows);
  if (ids.length) {
    await checkExport((await prompt.question("Original registry export path: ")).trim(), production, rows, ids);
  }
  return changes;
}

export async function manageShops(client: pg.PoolClient, prompt: Prompt,
  { production, menu, entries }: { production: boolean; menu: boolean; entries?: unknown }) {
  const rows = await registry(client);

  let changes: Change[];
  if (entries !== undefined) changes = await reviewImport(entries, rows, prompt, production);
  else if (!menu) changes = await manual(prompt, rows, "register", true);
  else {
    const choice = (await prompt.question(
      "1 List  2 Register  3 Edit  4 Import JSON  5 Deactivate  6 Reactivate  7 Verify\n8 Location coverage report  9 Review and import coordinates  0 Exit\nAction: ",
    )).trim();
    if (choice === "0") return;
    if (choice === "1") return console.log(JSON.stringify(rows, null, 2));
    if (choice === "8") {
      const data = researchExport(rows, production);
      const report = coverage(data.branches);
      console.table([report.total]);
      console.table(report.cities);
      console.log("Missing locations (active public branches)");
      console.table(data.branches.filter(row => row.active && !row.locationVerifiedAt)
        .map(({ id, name, address, city, country }) => ({ id, name, address, city, country })));
      if ((await prompt.question("Export public registry for research? [y/N] ")).trim().toLowerCase() === "y") {
        console.log("Saved research export:", await saveExport(data));
      }
      return;
    }
    if (choice === "4" || choice === "9") {
      const input = await readFileEntries((await prompt.question("JSON path: ")).trim());
      changes = await reviewImport(input, rows, prompt, production, choice === "9");
    } else {
      const actions = new Map<string, Action>([["2","register"],["3","update"],["5","deactivate"],["6","activate"],["7","verify"]]);
      const action = actions.get(choice);
      if (!action) throw new RegistrationError("Invalid action.");
      changes = await manual(prompt, rows, action, false);
    }
  }
  if (!changes.length) return console.log("No changes.");
  for (const change of changes) preview(change);
  const scope = changes.length === 1 ? "this change" : `all ${changes.length} changes`;
  const target = production ? " in PRODUCTION" : " locally";
  const answer = await prompt.question(`Confirm ${scope}${target}? [y/N] `);
  if (answer.trim().toLowerCase() !== "y") {
    return console.log("Cancelled. No changes saved.");
  }
  await save(client, rows, changes);
  console.log("Saved branches:", changes.length);
}

export async function runRegistration(args: string[]) {
  const flags = [...args];
  const production = flags[0] === "--production";
  if (production) flags.shift();
  const menu = flags[0] === "--menu";
  if (menu) flags.shift();
  if (!production && flags.length === 2 && flags[0] === "--check") {
    console.log("Valid entries:", parseImport(await readFileEntries(flags[1])).length);
    return;
  }
  const file = flags.length === 2 && flags[0] === "--file" ? flags[1] : undefined;
  if ((flags.length && !file) || !process.stdin.isTTY || !process.stdout.isTTY) {
    throw new RegistrationError("Use an interactive terminal and optionally --file PATH.");
  }
  const entries = file ? parseImport(await readFileEntries(file)) : undefined;
  const config = production ? productionConnection() : {
    host: "127.0.0.1", port: 5433, database: "deeg", user: "deeg",
    password: z.string().min(1).parse(process.env.POSTGRES_PASSWORD), ssl: false,
  };
  console.log(production ? "PRODUCTION" : "Local", config.host, config.database, config.user);
  const pool = new pg.Pool(config);
  const client = await pool.connect();
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    if (production) {
      const session = await client.query("SELECT current_database() AS db, current_user AS role");
      verifyProductionSession(session.rows[0]);
    }
    await manageShops(client, prompt, { production, menu, entries });
  } finally {
    prompt.close();
    client.release();
    await pool.end();
  }
}

if (import.meta.main) {
  runRegistration(process.argv.slice(2)).catch(error => {
    if (error instanceof z.ZodError) console.error("Invalid data:", z.prettifyError(error));
    else console.error(error instanceof RegistrationError ? error.message :
      error instanceof SyntaxError ? "Invalid JSON." : "Check the file, terminal, database access and migrations.");
    process.exitCode = 1;
  });
}
