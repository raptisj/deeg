import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, test } from "vitest";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function checkout() {
  const cwd = mkdtempSync(join(tmpdir(), "deeg-cloud-"));
  dirs.push(cwd);
  for (const file of ["package.json", ".nvmrc"]) copyFileSync(file, join(cwd, file));
  const stub = (name: string, command: string) =>
    writeFileSync(join(cwd, name), "#!/bin/sh\n" + command, { mode: 0o700 });
  stub("pnpm", 'if [ "$1" = --version ]; then node -p \'require("./package.json").packageManager.split("@")[1]\'; else echo "$*" >> calls; fi');
  stub("docker", 'echo "$*" >> calls');
  const run = (mode: string, overrides = {}) => spawnSync("bash", [join(process.cwd(), "scripts/codex-cloud.sh"), mode], {
    cwd, encoding: "utf8", env: { NODE_ENV: "test", PATH: cwd + ":" + process.env.PATH, ...overrides },
  });
  return { cwd, run, calls: () => readFileSync(join(cwd, "calls"), "utf8") };
}

test("installation pulls the image without starting the database", () => {
  const { run, calls } = checkout();
  expect(run("install").status).toBe(0);
  expect(calls()).toContain("install --frozen-lockfile");
  expect(calls()).toContain("playwright install --with-deps --only-shell chromium");
  expect(calls()).toContain("pull db");
  expect(calls()).not.toContain("up -d");
});

test("database startup reuses generated settings and rejects remote targets", () => {
  const { cwd, run, calls } = checkout();
  const path = join(cwd, ".env.local");
  writeFileSync(path, "DATABASE_URL=postgresql://remote.invalid/deeg\n");
  expect(run("db").status).toBe(1);
  expect(run("db", { DATABASE_URL: "postgresql://remote.invalid/deeg" }).status).toBe(1);
  expect(calls()).not.toContain("up -d");
  rmSync(path);
  mkdirSync(join(cwd, "scripts"));
  copyFileSync("scripts/local-env.mjs", join(cwd, "scripts/local-env.mjs"));
  expect(run("db").status).toBe(0);
  const initial = readFileSync(path, "utf8");
  expect(run("db").status).toBe(0);
  expect(readFileSync(path, "utf8") === initial).toBe(true);
  expect(calls()).toContain("--host=unix:///var/run/docker.sock compose -f compose.yaml -p deeg-cloud --env-file .env.local up -d --wait db");
});
