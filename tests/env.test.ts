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

const local = { ...valid, NODE_ENV: "development", LOCAL_SKIP_EMAIL_VERIFICATION: "true" };

test("local email testing requires an explicit opt-in and local services", () => {
  expect(readAuthEnvironment(local).skipEmailVerification).toBe(true);
  for (const override of [
    { LOCAL_SKIP_EMAIL_VERIFICATION: undefined },
    { LOCAL_SKIP_EMAIL_VERIFICATION: "false" },
    { NODE_ENV: "production" },
    { NODE_ENV: "test" },
    { BETTER_AUTH_URL: "https://localhost.example.org" },
    { DATABASE_URL: "postgres://db.example.org/deeg" },
    { DATABASE_URL: "postgres://localhost/deeg?host=db.example.org" },
  ]) {
    expect(readAuthEnvironment({ ...local, ...override }).skipEmailVerification).toBe(false);
  }
  expect(() => readAuthEnvironment({ ...local, LOCAL_SKIP_EMAIL_VERIFICATION: "yes" })).toThrow();
});

test("remote password access without verification requires an explicit false", () => {
  const remote = {
    ...local, NODE_ENV: "production", BETTER_AUTH_URL: "https://example.org",
    DATABASE_URL: "postgres://db.example.org/deeg",
  };
  for (const value of [undefined, "", "true", "false"]) {
    expect(readAuthEnvironment({ ...remote, REQUIRE_EMAIL_VERIFICATION: value }).skipEmailVerification)
      .toBe(value === "false");
  }
  expect(() => readAuthEnvironment({ ...remote, REQUIRE_EMAIL_VERIFICATION: "0" })).toThrow();
  expect(readAuthEnvironment({ ...local, REQUIRE_EMAIL_VERIFICATION: "true" }).skipEmailVerification).toBe(false);
});
