import { afterEach, beforeEach, expect, test, vi } from "vitest";
import pg from "pg";
import { rootCertificates } from "node:tls";
import { productionConnection } from "../scripts/production-db.mjs";

const mocks = vi.hoisted(() => ({
  spawnSync: vi.fn(), execFileSync: vi.fn(), read: vi.fn(), answer: vi.fn(), migrate: vi.fn(), query: vi.fn(),
}));
vi.mock("node:child_process", async importOriginal => ({
  ...await importOriginal<typeof import("node:child_process")>(), execFileSync: mocks.execFileSync, spawnSync: mocks.spawnSync,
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

test.each([0, 2])("production psql isolates the reader and removes its passfile on exit %i", async status => {
  const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
  process.argv = [process.execPath, "scripts/production-psql.mjs"];
  mocks.execFileSync.mockReturnValueOnce("192.0.2.7\n").mockReturnValueOnce("fixture:secret\\value\n");
  let file = "";
  let contents = "";
  let mode = 0;
  mocks.spawnSync.mockImplementation((_command, _args, { env }) => {
    file = env.PGPASSFILE;
    contents = fs.readFileSync(file, "utf8");
    mode = fs.statSync(file).mode & 0o777;
    return { status };
  });
  vi.stubEnv("PGHOSTADDR", "127.0.0.1");
  vi.stubEnv("PGPASSWORD", "other-secret");
  try {
    await import("../scripts/production-psql.mjs");
  } finally {
    vi.unstubAllEnvs();
  }
  expect(process.exitCode).toBe(status);
  expect(console.log).toHaveBeenCalledWith(expect.stringContaining("Network Access"), "192.0.2.7");
  expect(mocks.execFileSync).toHaveBeenCalledWith("/usr/bin/security", [
    "find-generic-password", "-s", "deeg.production.readonly", "-a", "deeg_readonly", "-w",
  ], expect.anything());
  expect(mocks.spawnSync).toHaveBeenCalledWith("psql", expect.arrayContaining([
    "-X", "-w", host, "25060", "deeg", "deeg_readonly", "HISTFILE=/dev/null",
  ]), expect.objectContaining({ stdio: "inherit", env: expect.objectContaining({
    PGSSLMODE: "verify-full", PGSSLROOTCERT: expect.stringMatching(/production-ca\.crt$/),
    PGOPTIONS: expect.stringContaining("default_transaction_read_only=on"),
  }) }));
  expect(JSON.stringify(mocks.spawnSync.mock.calls)).not.toMatch(/fixture|other-secret|PGHOSTADDR/);
  expect(contents).toBe(`${host}:25060:deeg:deeg_readonly:fixture\\:secret\\\\value\n`);
  expect(mode).toBe(0o600);
  expect(fs.existsSync(file)).toBe(false);
});

test("production psql rejects role overrides before reading Keychain", async () => {
  process.argv = [process.execPath, "scripts/production-psql.mjs", "-U", "doadmin"];
  await import("../scripts/production-psql.mjs");
  expect(process.exitCode).toBe(1);
  expect(mocks.execFileSync).not.toHaveBeenCalled();
  expect(mocks.spawnSync).not.toHaveBeenCalled();
});

test("production psql never falls back when Keychain access fails", async () => {
  process.argv = [process.execPath, "scripts/production-psql.mjs"];
  mocks.execFileSync.mockReturnValueOnce("192.0.2.7\n").mockImplementation(() => { throw new Error("fixture-secret"); });
  await import("../scripts/production-psql.mjs");
  expect(process.exitCode).toBe(1);
  expect(mocks.spawnSync).not.toHaveBeenCalled();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("fixture-secret");
});

test.each([
  ["y", true], [" Y ", true], ["n", false], ["", false], ["register test-shop-skg", false],
] as const)("production shop confirmation accepts only y or Y (%s)", async (answer, confirmed) => {
  const { runRegistration } = await import("../scripts/register-shop.mjs");
  const release = vi.fn();
  const query = vi.fn().mockResolvedValueOnce({ rows: [{ db: "deeg", role: "deeg_migrator" }] })
    .mockResolvedValue({ rows: [] });
  vi.spyOn(pg.Pool.prototype, "connect").mockImplementation(vi.fn().mockResolvedValue({ query, release }));
  vi.spyOn(pg.Pool.prototype, "end").mockImplementation(vi.fn());
  for (const value of ["Test Shop", "1 Street", "West", "Thessaloniki", "GR", answer]) {
    mocks.answer.mockResolvedValueOnce(value);
  }
  await runRegistration(["--production"]);
  expect(mocks.answer).toHaveBeenLastCalledWith("Confirm this change in PRODUCTION? [y/N] ");
  expect(query.mock.calls.some(([sql]) => sql.startsWith("INSERT INTO public.shops"))).toBe(confirmed);
  expect(release).toHaveBeenCalledOnce();
});

test.each([
  [false, "y", "locally", true],
  [true, " Y ", "in PRODUCTION", true],
  [true, "", "in PRODUCTION", false],
  [true, "yes", "in PRODUCTION", false],
] as const)("shop batch previews every change before one confirmation (production=%s, answer=%s)", async (production, answer, target, confirmed) => {
  const { manageShops } = await import("../scripts/register-shop.mjs");
  const query = vi.fn().mockResolvedValue({ rows: [] });
  const client = { query } as unknown as pg.PoolClient;
  const shop = { name: "First", address: "1 Street", neighbourhood: "Centre", city: "Athens", country: "GR" };
  const entries = [shop, { ...shop, name: "Second", address: "2 Street" }];
  const question = vi.fn(async () => {
    expect(vi.mocked(console.log).mock.calls.filter(([action]) => action === "register")
      .map(([, slug]) => slug)).toEqual(["first-ath", "second-ath"]);
    expect(query).not.toHaveBeenCalledWith("BEGIN");
    return answer;
  });
  await manageShops(client, { question }, { production, menu: true, entries });
  expect(question).toHaveBeenCalledExactlyOnceWith(`Confirm all 2 changes ${target}? [y/N] `);
  const sql = query.mock.calls.map(([statement]) => statement);
  expect(sql.filter(statement => statement.startsWith("INSERT INTO public.shops"))).toHaveLength(confirmed ? 2 : 0);
  expect(sql.filter(statement => statement === "BEGIN" || statement === "COMMIT"))
    .toEqual(confirmed ? ["BEGIN", "COMMIT"] : []);
});

test("production registration rejects an unexpected database role before listing or writing", async () => {
  const { runRegistration } = await import("../scripts/register-shop.mjs");
  const query = vi.fn().mockResolvedValue({ rows: [{ db: "deeg", role: "deeg_app" }] });
  vi.spyOn(pg.Pool.prototype, "connect").mockImplementation(vi.fn().mockResolvedValue({ query, release: vi.fn() }));
  vi.spyOn(pg.Pool.prototype, "end").mockImplementation(vi.fn());
  await expect(runRegistration(["--production"])).rejects.toThrow();
  expect(query).toHaveBeenCalledOnce();
  expect(mocks.answer).not.toHaveBeenCalled();
});
