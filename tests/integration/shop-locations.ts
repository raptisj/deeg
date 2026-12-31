import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type pg from "pg";
import { expect, vi } from "vitest";
import { manageShops } from "../../scripts/register-shop.mjs";

export async function locationImportScenario(pool: pg.Pool) {
  const client = await pool.connect();
  const folder = mkdtempSync(join(tmpdir(), "deeg-location-"));
  const file = join(folder, "points.json");
  const original = join(folder, "registry.json");
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  const run = (answers: string[], entries?: unknown) => manageShops(client,
    { question: async () => answers.shift() ?? "" }, { menu: true, production: false, entries });
  const read = async () => (await client.query(`SELECT s.*, s.updated_at::text AS version,
    l.verified_at AS link_time FROM shops s LEFT JOIN shop_links l ON l.shop_id=s.id
    WHERE slug IN ('alpha-pins-city','beta-pins-city') ORDER BY slug`)).rows;
  async function exportRegistry() {
    output.mockClear();
    await run(["8", "y"]);
    const path = output.mock.calls.find(args => args[0] === "Saved research export:")?.[1];
    expect(path).toMatch(/^shop-reviews\/locations\/local\/registry-/);
    try {
      const data = readFileSync(path, "utf8");
      writeFileSync(original, data);
      return JSON.parse(data);
    } finally {
      rmSync(path);
    }
  }
  try {
    const point = { latitude: 38, longitude: 24, locationSource: "manual" };
    await run(["2", "Alpha Pins", "1 Pin", "Centre", "City", "GR", ...Array(6).fill(""),
      "38", "24", "manual", "y"]);
    await run(["y"], { name: "Beta Pins", address: "2 Pin", neighbourhood: "Centre", city: "City",
      country: "GR", website: "https://beta.example.org", ...point });
    const before = await read();
    expect(before.map(row => row.longitude)).toEqual([24, 24]);
    const changes = before.map(({ id }, index) => ({ id, ...point, locationSource: "overture", longitude: 25 + index }));
    const data = await exportRegistry();
    const [first, second] = changes;
    writeFileSync(file, JSON.stringify(changes));
    const review = ["9", file, original];
    await run([...review, "n"]);
    expect(await read()).toEqual(before);
    for (const change of [{ address: "Wrong street" }, { updated_at: "earlier" }]) {
      const stale = structuredClone(data);
      Object.assign(stale.branches.find((row: { id: string }) => row.id === second.id), change);
      writeFileSync(original, JSON.stringify(stale));
      const answers = [...review, "y"];
      await expect(run(answers)).rejects.toThrow("stale");
      expect(answers).toEqual(["y"]);
    }
    writeFileSync(original, JSON.stringify({ ...data, environment: "production" }));
    await expect(run([...review])).rejects.toThrow("environment");
    writeFileSync(original, JSON.stringify(data));
    await run([...review, "y"]);
    const saved = await read();
    expect(saved.map(row => row.location_source)).toEqual(["overture", "overture"]);
    expect(saved.map(row => row.longitude)).toEqual([25, 26]);
    expect(saved[1]).toMatchObject({ verified_at: before[1].verified_at, link_time: before[1].link_time });
    await exportRegistry();
    const answers = [...review, "y"];
    await run(answers);
    expect(answers).toEqual(["y"]);
    expect(await read()).toEqual(saved);
    const moved = { ...first, address: "3 Pin", longitude: 27 };
    writeFileSync(file, JSON.stringify(moved));
    await expect(run([...review])).rejects.toThrow("Provide only");
    await run(["4", file, original, "y"]);
    expect((await read())[0]).toMatchObject({ address: "3 Pin", longitude: 27 });
    await expect(run([original, "y"], moved)).rejects.toThrow("stale");
    await run(["3", first.id, ...Array(11).fill(""), "-", "y"]);
    expect((await read())[0]).toMatchObject({ latitude: null, longitude: null,
      location_source: null, location_verified_at: null });
    await exportRegistry();
    await expect(manageShops(client, { question: async message => {
      if (message.startsWith("Original")) return original;
      await pool.query("UPDATE shops SET longitude=33 WHERE id=$1", [second.id]);
      return "y";
    } }, { production: false, menu: true, entries: first })).rejects.toThrow("registry changed");
    expect((await read())[0].longitude).toBeNull();
  } finally {
    output.mockRestore();
    client.release();
    rmSync(folder, { recursive: true });
  }
}
