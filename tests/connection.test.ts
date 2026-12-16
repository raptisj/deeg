import { expect, test } from "vitest";
import { databaseConnection } from "../src/db/connection";

const url = "postgresql://deeg_app@db.example.invalid:25060/deeg";
const ca = "-----BEGIN CERTIFICATE-----\nfixture\n-----END CERTIFICATE-----";

test("managed TLS keeps the cluster CA and verifies the server even with URL sslmode", () => {
  expect(databaseConnection(url + "?sslmode=require", ca)).toEqual({
    connectionString: url, ssl: { ca, rejectUnauthorized: true },
  });
  expect(() => databaseConnection(url, "invalid")).toThrow("Invalid managed database");
  expect(() => databaseConnection(url + "?ssl=false", ca)).toThrow("Invalid managed database");
});

test("Compose needs no managed certificate", () => {
  const local = "postgresql://deeg@127.0.0.1:5433/deeg";
  expect(databaseConnection(local, "")).toEqual({ connectionString: local });
});
