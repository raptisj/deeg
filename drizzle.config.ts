import { defineConfig } from "drizzle-kit";
import { existsSync } from "node:fs";
import { z } from "zod";

// Generation and metadata checks need no database. Only Studio gets credentials.
function studioCredentials() {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const parsed = z.url({ protocol: /^postgres(ql)?$/ }).safeParse(process.env.DATABASE_URL);
  const url = parsed.success ? new URL(parsed.data) : null;
  if (!url || url.host !== "127.0.0.1:5433" || url.pathname !== "/deeg" ||
      url.username !== "deeg" || url.search || url.hash || process.env.NODE_ENV === "production") {
    throw new Error("Studio requires the local Compose database.");
  }
  return { url: url.href };
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/*.ts",
  out: "./drizzle",
  ...(process.argv.includes("studio") ? { dbCredentials: studioCredentials() } : {}),
});
