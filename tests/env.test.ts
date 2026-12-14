import { expect, test } from "vitest";
import { validateEnvironment } from "../src/server/env";

test("the shell needs no credentials", () => {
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
