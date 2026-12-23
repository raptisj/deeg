import { expect, test } from "vitest";
import { localTarget } from "../scripts/seed-dev.mts";

const url = "postgresql://deeg:test%40only@127.0.0.1:5433/deeg";
const local = { NODE_ENV: "development", DATABASE_URL: url, POSTGRES_PASSWORD: "test@only" } as const;

test("the seed connects only to the exact local Compose target", () => {
  expect(localTarget(local)).toMatchObject({ host: "127.0.0.1", port: 5433, database: "deeg", user: "deeg", ssl: false });
});

test.each([
  { NODE_ENV: "production" as const },
  { DATABASE_URL: url.replace("127.0.0.1", "db.example.com") },
  { DATABASE_URL: url.replace("5433", "25060") },
  { DATABASE_URL: url + "_dev" },
  { DATABASE_URL: url + "?host=db.example.com" },
  { DATABASE_URL: url + "#fragment" },
  { DATABASE_URL: url.replace("deeg:", "deeg_migrator:") },
  { DATABASE_CA_CERT: "configured" },
  { MIGRATION_ALLOW_REMOTE: "true" },
  { POSTGRES_PASSWORD: "mismatch" },
])("rejects unsafe seed configuration %#", overrides => {
  expect(() => localTarget({ ...local, ...overrides })).toThrow();
});
