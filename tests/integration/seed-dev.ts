import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEnv } from "node:util";
import type { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { expect, test } from "vitest";
import { readAIConfig } from "../../src/server/ai/config";
import { readDigs } from "../../src/server/repositories/digs";
import { albumService } from "../../src/server/services/albums";
import type { createAuth } from "../../src/server/create-auth";

export function devSeedScenario(pool: Pool, auth: ReturnType<typeof createAuth>) {
  test("dev seed signs in both accounts, isolates discoveries and preserves edits on repeat", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "deeg-dev-"));
    const path = join(cwd, ".env.seed-dev");
    const db = drizzle(pool);
    const run = (model = "demo-model") => spawnSync(process.execPath, [
      "--conditions=react-server", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", join(process.cwd(), "scripts/seed-dev.mts"),
    ], { cwd, encoding: "utf8", env: { ...process.env, GEMINI_MODEL: model, DATABASE_CA_CERT: "" } });
    try {
      // Invalid settings fail after registration, so the first identity must roll back too.
      expect(run("invalid/model").status).toBe(1);
      expect((await pool.query("select id from \"user\" where email='digger@example.invalid'")).rowCount).toBe(0);
      const first = run();
      expect(first.status, first.stderr).toBe(0);
      expect(statSync(path).mode & 0o777).toBe(0o600);
      const secrets = parseEnv(readFileSync(path, "utf8"));
      const login = async (name: string) => {
        const password = secrets[name.toUpperCase() + "_PASSWORD"]!;
        expect((first.stdout + first.stderr).includes(password)).toBe(false);
        const { user } = await auth.api.signInEmail({ body: { email: name + "@example.invalid", password } });
        expect(user.emailVerified).toBe(true);
        return user;
      };
      const digger = await login("digger");
      const empty = await login("empty");
      const archive = async (owner: { id: string }) => (await readDigs(db, owner, { view: "archive", limit: 20 })).digs;
      const digs = await archive(digger);
      expect(digs).toHaveLength(6);
      expect(digs.reduce((n, d) => n + d.scans, 0)).toBe(48);
      expect(new Set(digs.flatMap(d => d.shop ? [d.shop.slug] : [])).size).toBe(4);
      expect(await archive(empty)).toEqual([]);
      const config = readAIConfig({ GEMINI_MODEL: "demo-model" });
      const service = albumService(db, digger, config);
      const id = digs[0].items[0].albumId;
      expect((await service.read(id))?.insights?.context).toContain("Sample interpretation");
      expect((await service.related(id)).items.length).toBeGreaterThan(0);
      expect(await albumService(db, empty, config).read(id)).toBeNull();
      const counts = async (owner: string) => (await pool.query(`
        select (select count(distinct album_id)::int from scans where user_id=$1) albums,
          (select count(*)::int from album_insights where user_id=$1) notes,
          (select count(*)::int from ai_usage where user_id=$1) usage,
          count(*) filter(where status='want')::int want, count(*) filter(where status='have')::int have
        from library_items where user_id=$1`, [owner])).rows[0];
      expect(await counts(digger.id)).toEqual({ albums: 23, notes: 20, usage: 0, want: 8, have: 5 });
      expect(await counts(empty.id)).toEqual({ albums: 0, notes: 0, usage: 0, want: 0, have: 0 });
      await pool.query("update library_items set status='have' where user_id=$1", [digger.id]);
      expect(run().status).toBe(0);
      expect(await counts(digger.id)).toMatchObject({ want: 0, have: 13 });
      expect((await archive(digger)).map(d => d.id)).toEqual(digs.map(d => d.id));
      rmSync(path);
      expect(run().status).toBe(1);
      expect((await login("empty")).id).toBe(empty.id);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }, 30000);
}
