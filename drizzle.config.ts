import { defineConfig } from "drizzle-kit";
import { existsSync } from "node:fs";
import { z } from "zod";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (process.argv.includes("migrate") && !url) throw new Error("Missing DATABASE_URL");
if (url && !z.url({ protocol: /^postgres(ql)?$/, hostname: /.+/ }).safeParse(url).success) {
  throw new Error("Invalid DATABASE_URL");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/*.ts",
  out: "./drizzle",
  dbCredentials: { url: url ?? "" },
});
