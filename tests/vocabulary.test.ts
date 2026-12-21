import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { localTarget, options, snapshot } from "../scripts/vocabulary.mjs";
import { verifyProductionSession } from "../scripts/production-db.mjs";

test("the checked-in vocabulary matches its manifest and separates search hints", () => {
  const data = snapshot();
  expect(data.tags).toHaveLength(2732);
  expect(data.aliases).toHaveLength(1196);
  expect(data.aliases.filter(a => a.kind === "search-hint")).toHaveLength(80);
  expect(data.tags.filter(t => ["hyper techno", "hypertechno"].includes(t.name))).toHaveLength(2);
});

test("rejects tampering, normalized alias collisions and orphaned references", () => {
  const dir = mkdtempSync(join(tmpdir(), "deeg-vocabulary-"));
  try {
    cpSync("src/vocabulary", dir, { recursive: true });
    const file = join(dir, "genre-aliases.json");
    const rows = JSON.parse(readFileSync(file, "utf8"));
    const manifest = join(dir, "manifest.json");
    const meta = JSON.parse(readFileSync(manifest, "utf8"));
    function update() {
      writeFileSync(file, JSON.stringify(rows));
      meta.files["genre-aliases.json"].sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
      writeFileSync(manifest, JSON.stringify(meta));
    }
    writeFileSync(file, "[]");
    expect(() => snapshot(dir)).toThrow(/Checksum/);
    rows[0].alias = "JAZZ";
    update();
    expect(() => snapshot(dir)).toThrow(/Duplicate/);
    rows[0].genreId = "00000000-0000-4000-8000-000000000000";
    update();
    expect(() => snapshot(dir)).toThrow(/Unknown genre/);
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("local commands cannot silently select production or accept connection overrides", () => {
  const url = "postgres://deeg:test@127.0.0.1:5433/deeg";
  expect(localTarget(url).database).toBe("deeg");
  for (const bad of [url + "?host=remote", url.replace("127.0.0.1", "remote"), url + "_other"])
    expect(() => localTarget(bad)).toThrow();
  expect(options(["production-seed", "--dry-run"])).toEqual({ validate: false, comparing: false, diagnose: false, production: true, write: false, mapping: false });
  expect(options(["production-status"]).write).toBe(false);
  expect(() => options(["seed", "--production"])).toThrow();
  expect(() => options(["seed", "--dryrun"])).toThrow();
  expect(() => verifyProductionSession({ db: "deeg", role: "deeg_app" })).toThrow();
});
