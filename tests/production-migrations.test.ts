import { afterEach, beforeEach, expect, test, vi } from "vitest";
import pg from "pg";
import { rootCertificates } from "node:tls";
import { productionConnection } from "../scripts/production-db.mjs";

const mocks = vi.hoisted(() => ({
  execFileSync: vi.fn(), read: vi.fn(), answer: vi.fn(), migrate: vi.fn(), query: vi.fn(),
}));
vi.mock("node:child_process", async importOriginal => ({
  ...await importOriginal<typeof import("node:child_process")>(), execFileSync: mocks.execFileSync,
}));
vi.mock("node:fs", async importOriginal => ({
  ...await importOriginal<typeof import("node:fs")>(), readFileSync: mocks.read,
}));
vi.mock("node:readline/promises", () => ({
  createInterface: () => ({ question: mocks.answer, close: vi.fn(), once: vi.fn() }),
}));
vi.mock("drizzle-orm/node-postgres/migrator", () => ({ migrate: mocks.migrate }));

const host = "deeg-db-do-user-123-0.l.db.ondigitalocean.com";
const argv = process.argv;
const exitCode = process.exitCode;

beforeEach(async () => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.spyOn(process, "platform", "get").mockReturnValue("darwin");
  vi.spyOn(process, "stdin", "get").mockReturnValue({ isTTY: true } as typeof process.stdin);
  vi.spyOn(process, "stdout", "get").mockReturnValue({ isTTY: true } as typeof process.stdout);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
  mocks.read.mockImplementation((path: string) => {
    if (path.endsWith("production-host")) return host;
    if (path.endsWith("production-ca.crt")) return rootCertificates[0];
    return fs.readFileSync(path, "utf8");
  });
  mocks.execFileSync.mockReturnValue("fixture-secret\n");
  mocks.query.mockResolvedValue({ rows: [{ db: "deeg", role: "deeg_migrator", name: null }] });
  vi.spyOn(pg.Client.prototype, "connect").mockImplementation(vi.fn());
  vi.spyOn(pg.Client.prototype, "end").mockImplementation(vi.fn());
  vi.spyOn(pg.Client.prototype, "query").mockImplementation(mocks.query);
  process.argv = [process.execPath, "scripts/migrate.mjs", "--production"];
  process.exitCode = 0;
});

afterEach(() => {
  process.argv = argv;
  process.exitCode = exitCode;
  vi.restoreAllMocks();
});

test("production uses the dedicated role, pinned CA and Keychain password", () => {
  expect(productionConnection()).toMatchObject({
    user: "deeg_migrator", database: "deeg", host, port: 25060, password: "fixture-secret",
    ssl: { rejectUnauthorized: true, ca: rootCertificates[0] },
  });
  expect(mocks.execFileSync).toHaveBeenCalledWith("/usr/bin/security", [
    "find-generic-password", "-s", "deeg.production.migrations", "-a", "deeg_migrator", "-w",
  ], expect.anything());
});

test("invalid host stops before Keychain lookup", () => {
  mocks.read.mockReturnValueOnce("localhost");
  expect(() => productionConnection()).toThrow();
  expect(mocks.execFileSync).not.toHaveBeenCalled();
});

test("Keychain failure has no fallback and logs no credentials", async () => {
  mocks.execFileSync.mockImplementation(() => { throw new Error("fixture-secret"); });
  await import("../scripts/migrate.mjs");
  expect(process.exitCode).toBe(1);
  expect(pg.Client.prototype.connect).not.toHaveBeenCalled();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("fixture-secret");
});

test("status uses a read-only transaction without prompting or writing", async () => {
  process.argv.push("--status");
  mocks.execFileSync.mockReturnValueOnce("192.0.2.7\n");
  await import("../scripts/migrate.mjs");
  expect(process.exitCode).toBe(0);
  expect(mocks.execFileSync).toHaveBeenNthCalledWith(1, "/usr/bin/curl",
    expect.arrayContaining(["-4", "https://api.ipify.org"]), expect.anything());
  expect(console.log).toHaveBeenNthCalledWith(1, expect.stringContaining("Network Access"), "192.0.2.7");
  expect(console.log).toHaveBeenCalledBefore(vi.mocked(pg.Client.prototype.connect));
  expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("READ ONLY"));
  expect(mocks.answer).not.toHaveBeenCalled();
  expect(mocks.migrate).not.toHaveBeenCalled();
});

test("wrong session role fails before confirmation", async () => {
  mocks.query.mockResolvedValueOnce({ rows: [{ db: "deeg", role: "doadmin" }] });
  await import("../scripts/migrate.mjs");
  expect(process.exitCode).toBe(1);
  expect(mocks.answer).not.toHaveBeenCalled();
  expect(mocks.migrate).not.toHaveBeenCalled();
});

test.each(["", "yes", "migrate deeg"])("requires exact confirmation (%s)", async answer => {
  mocks.answer.mockResolvedValue(answer);
  await import("../scripts/migrate.mjs");
  expect(mocks.execFileSync).toHaveBeenCalledOnce();
  expect(mocks.answer).toHaveBeenCalledOnce();
  expect(mocks.migrate).toHaveBeenCalledTimes(answer === "migrate deeg" ? 1 : 0);
  expect(process.exitCode).toBe(answer === "migrate deeg" ? 0 : 1);
});

test("non-interactive apply cannot authorize migrations", async () => {
  vi.spyOn(process, "stdin", "get").mockReturnValue({ isTTY: false } as typeof process.stdin);
  await import("../scripts/migrate.mjs");
  expect(process.exitCode).toBe(1);
  expect(mocks.answer).not.toHaveBeenCalled();
  expect(mocks.migrate).not.toHaveBeenCalled();
});

test("generic remote mode rejects the production hostname", async () => {
  process.argv.pop();
  vi.stubEnv("DATABASE_URL", `postgresql://deeg_migrator:fixture@${host}:25060/deeg`);
  vi.stubEnv("MIGRATION_ALLOW_REMOTE", "true");
  try {
    await import("../scripts/migrate.mjs");
    expect(process.exitCode).toBe(1);
    expect(pg.Client.prototype.connect).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
  }
});

test.each(["::1", "invalid response", null])("IPv4 failure does not block status (%s)", async value => {
  process.argv.push("--status");
  mocks.execFileSync.mockImplementationOnce(() => {
    if (value === null) throw new Error("curl failed");
    return value;
  });
  await import("../scripts/migrate.mjs");
  expect(console.warn).toHaveBeenCalledWith("Public IPv4 lookup failed. Continuing with migration status.");
  expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining("READ ONLY"));
  expect(process.exitCode).toBe(0);
});
