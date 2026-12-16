import "server-only";
import { Pool } from "pg";
import { databaseConnection } from "./connection";
import { drizzle } from "drizzle-orm/node-postgres";
import { readAuthEnvironment } from "../server/env";

let pool: Pool | undefined;
export function getPool() {
  if (!pool) {
    pool = new Pool(databaseConnection(readAuthEnvironment(process.env).DATABASE_URL, process.env.DATABASE_CA_CERT));
    pool.on("error", () => console.error("DB_CONNECTION_FAILED"));
  }
  return pool;
}

export const getDb = () => drizzle(getPool());
