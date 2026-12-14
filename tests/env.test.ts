import { expect, test } from "vitest";
import { readAuthEnvironment, validateEnvironment } from "../src/server/env";

test("build-time validation needs no credentials", () => {
  expect(validateEnvironment({})).toBeUndefined();
  expect(validateEnvironment({ NODE_ENV: "", DATABASE_URL: "" })).toBeUndefined();
});

test("accepts local app and PostgreSQL URLs", () => {
  validateEnvironment({
    NODE_ENV: "development",
    NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    DATABASE_URL: "postgresql://localhost:5433/deeg",
  });
});

test.each([
  ["NODE_ENV", "other"],
  ["NEXT_PUBLIC_APP_URL", "invalid"],
  ["NEXT_PUBLIC_APP_URL", "javascript:alert(1)"],
  ["NEXT_PUBLIC_APP_URL", "https://user:example@localhost/"],
  ["DATABASE_URL", "mysql://user:example@localhost/db"],
  ["DATABASE_URL", "postgres:bad"],
])("rejects invalid %s and reports only the variable name", (key, value) => {
  expect(() => validateEnvironment({ [key]: value })).toThrowError(
    new Error(`Invalid environment variables: ${key}`),
  );
});

const valid = {
  DATABASE_URL: "postgresql://localhost/deeg",
  BETTER_AUTH_URL: "http://localhost:3000",
  BETTER_AUTH_SECRET: "x".repeat(64),
};

test("runtime allows an unconfigured provider without enabling it", () => {
  const env = readAuthEnvironment({ ...valid, RESEND_API_KEY: "", GOOGLE_CLIENT_ID: "" });
  expect(env.RESEND_API_KEY).toBeUndefined();
  expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
});

test.each([
  { BETTER_AUTH_SECRET: "short" },
  { DATABASE_URL: "" },
  { GOOGLE_CLIENT_SECRET: "incomplete" },
  { RESEND_API_KEY: "incomplete" },
  { BETTER_AUTH_URL: "http://example.org" },
  { BETTER_AUTH_URL: "https://example.org/other" },
])("rejects incomplete or insecure runtime configuration", (settings) => {
  expect(() => readAuthEnvironment({ ...valid, ...settings })).toThrow(/^Invalid authentication configuration: [A-Z_]+$/);
});
