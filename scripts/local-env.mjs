import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const path = ".env.local";
const current = existsSync(path) ? parseEnv(readFileSync(path, "utf8")) : {};
const password = current.POSTGRES_PASSWORD ?? randomBytes(32).toString("hex");
const defaults = {
  POSTGRES_PASSWORD: password,
  DATABASE_URL: `postgresql://deeg:${encodeURIComponent(password)}@127.0.0.1:5433/deeg`,
  BETTER_AUTH_URL: "http://localhost:3000",
  AI_CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
};
const missing = Object.entries(defaults).filter(([name]) => !(name in current));
if (missing.length) {
  appendFileSync(path, "\n" + missing.map(([name, value]) => name + "=" + value).join("\n") + "\n", { mode: 0o600 });
}
