// Schema generation only. Runtime uses the same four core models without plugins.
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { drizzle } from "drizzle-orm/node-postgres";
import { randomBytes } from "node:crypto";

export const auth = betterAuth({
  secret: randomBytes(32).toString("hex"),
  baseURL: "http://localhost:3000",
  database: drizzleAdapter(drizzle.mock(), { provider: "pg" }),
});
