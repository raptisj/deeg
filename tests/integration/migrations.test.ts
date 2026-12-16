import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import journal from "../../drizzle/meta/_journal.json";

const url = new URL(process.env.DATABASE_URL ?? "");
if (url.host !== "127.0.0.1:5433" || url.username !== "deeg" || url.search ||
    !/^\/deeg_test_[0-9a-f]{20}$/.test(url.pathname)) throw new Error("Use pnpm test:integration");
const admin = new pg.Client({ connectionString: url.href });
const name = "deeg_test_" + randomBytes(10).toString("hex");
url.pathname = "/" + name;
const db = new pg.Client({ connectionString: url.href });
const dir = mkdtempSync(join(tmpdir(), "deeg-migrations-"));
let created = false;

beforeAll(async () => {
  await admin.connect();
  await admin.query(`CREATE DATABASE "${name}"`);
  created = true;
  await db.connect();
  cpSync("drizzle", join(dir, "drizzle"), { recursive: true });
});

afterAll(async () => {
  try {
    await db.end();
    if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`);
  } finally {
    await admin.end();
    rmSync(dir, { recursive: true });
  }
});

function run(...args: string[]) {
  return new Promise<{ code: number | null; output: string }>((resolveRun, reject) => {
    const child = spawn(process.execPath, [resolve("scripts/migrate.mjs"), ...args], {
      cwd: dir, env: { NODE_ENV: "test", DATABASE_URL: url.href },
    });
    let output = "";
    child.stdout.on("data", chunk => output += chunk);
    child.stderr.on("data", chunk => output += chunk);
    child.on("error", reject);
    child.on("close", code => resolveRun({ code, output }));
  });
}

test("read-only status, concurrent initialization, upgrade, repeat and failure recovery", async () => {
  const count = journal.entries.length;
  expect(await run("--status")).toMatchObject({ code: 0, output: expect.stringContaining("0 applied") });
  expect((await db.query("SELECT to_regnamespace('drizzle') AS result")).rows[0].result).toBeNull();

  const results = await Promise.all([run(), run()]);
  expect(results.map(r => r.code)).toEqual([0, 0]);
  expect(results.filter(r => r.output.includes("Migrations committed"))).toHaveLength(1);
  expect((await db.query("SELECT * FROM drizzle.__drizzle_migrations")).rowCount).toBe(count);
  await db.query("CREATE TABLE fixture (id int PRIMARY KEY)");
  await db.query("INSERT INTO fixture VALUES (42)");

  const extra = { ...journal.entries[count - 1], idx: count, tag: "fixture", when: journal.entries[count - 1].when + 1 };
  writeFileSync(join(dir, "drizzle/meta/_journal.json"), JSON.stringify({ ...journal, entries: [...journal.entries, extra] }));
  const file = join(dir, "drizzle/fixture.sql");
  const sql = "ALTER TABLE fixture ADD COLUMN label text DEFAULT 'kept';";
  writeFileSync(file, sql + "--> statement-breakpoint\nSELECT 'private-marker', 1/0;");
  const failure = await run();
  expect(failure.code).toBe(1);
  expect(failure.output).toContain("22012");
  expect(failure.output).not.toContain("private-marker");
  expect((await db.query("SELECT * FROM fixture")).rows).toEqual([{ id: 42 }]);
  expect((await run("--status")).output).toContain("1 pending");

  writeFileSync(file, sql);
  expect((await run()).code).toBe(0);
  expect(await run()).toMatchObject({ code: 0, output: expect.stringContaining("0 pending") });
  expect((await db.query("SELECT * FROM fixture")).rows).toEqual([{ id: 42, label: "kept" }]);
  expect((await db.query("SELECT * FROM drizzle.__drizzle_migrations")).rowCount).toBe(count + 1);
  writeFileSync(file, sql + "\n");
  expect(await run()).toMatchObject({ code: 1, output: expect.stringContaining("checksums") });
}, 30000);
