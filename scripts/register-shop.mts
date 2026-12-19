import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import pg from "pg";
import { productionConnection, verifyProductionSession } from "./production-db.mjs";
import { z } from "zod";

const field = z.string().trim().min(1).max(200).regex(/^[^\p{Cc}]+$/u);
const branch = z.strictObject({
  slug: field.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  name: field, address: field, neighbourhood: field, city: field, country: field,
});
const columns = "slug, name, address, neighbourhood, city, country";

export async function registerShop(client: pg.PoolClient, input: unknown) {
  const data = branch.parse(input);
  await client.query("BEGIN");
  try {
    await client.query("SET LOCAL lock_timeout = '5s'");
    // Registration is rare. Serialize the duplicate check across concurrent operators.
    await client.query("LOCK TABLE public.shops IN SHARE ROW EXCLUSIVE MODE");
    const { rows } = await client.query(
      `SELECT id, ${columns} FROM public.shops WHERE slug=$1 OR
       (lower(address)=lower($2) AND lower(city)=lower($3) AND lower(country)=lower($4))`,
      [data.slug, data.address, data.city, data.country],
    );
    let id = rows[0]?.id;
    if (rows.length) {
      if (rows.length !== 1 || Object.entries(data).some(([key, value]) => rows[0][key] !== value)) {
        throw new Error("Conflicting slug or address. Review the existing branch.");
      }
    } else {
      id = randomUUID();
      await client.query(`INSERT INTO public.shops (id, ${columns}) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, data.slug, data.name, data.address, data.neighbourhood, data.city, data.country]);
    }
    await client.query("COMMIT");
    return { id, created: !rows.length };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export async function runRegistration(args: string[]) {
  const production = args.length === 1 && args[0] === "--production";
  if ((args.length && !production) || !process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error("Interactive registration required");
  }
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
    console.log("Check for alternate spellings and inactive branches first.");
    console.table((await client.query(`SELECT ${columns}, active FROM public.shops ORDER BY name, address`)).rows);
    const input: Record<string, string> = {};
    for (const key of Object.keys(branch.shape)) {
      input[key] = await prompt.question(key === "slug" ? "slug (lowercase-words-with-hyphens): " : key + ": ");
    }
    const result = branch.safeParse(input);
    if (!result.success) {
      console.error("Invalid fields:", result.error.issues.map(issue => issue.path.join(".")).join(", "));
      process.exitCode = 1;
      return;
    }
    console.table([result.data]);
    if (production) {
      const expected = "register " + result.data.slug;
      if (await prompt.question(`Type "${expected}" to add this branch to PRODUCTION: `) !== expected) return;
    } else if ((await prompt.question("Register this branch? [y/N] ")).trim().toLowerCase() !== "y") return;
    const saved = await registerShop(client, result.data);
    console.log(saved.created ? "Registered" : "Already registered", saved.id);
  } finally {
    prompt.close();
    client.release();
    await pool.end();
  }
}

if (import.meta.main) {
  runRegistration(process.argv.slice(2)).catch(error => {
    console.error(error instanceof Error && error.message.startsWith("Conflicting slug")
      ? error.message : "Registration failed. Check terminal, database access and migrations.");
    process.exitCode = 1;
  });
}
