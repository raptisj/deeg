import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import pg from "pg";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const password = process.env.POSTGRES_PASSWORD;
if (!password) throw new Error("Set POSTGRES_PASSWORD for local Compose first");

// Never use DATABASE_URL or external credentials from the calling environment.
const db = "deeg_test_" + randomBytes(10).toString("hex");
const admin = new pg.Client({ host: "127.0.0.1", port: 5433, database: "deeg", user: "deeg", password, ssl: false });
const localAuth = process.argv[2] === "local-auth";
const passwordOnly = process.argv[2] === "password-only";
const browser = passwordOnly || process.argv[2] === "e2e";
const env = {
  ...process.env,
  LOGSNAG_TOKEN: "", LOGSNAG_PROJECT: "",
  MIGRATION_ALLOW_REMOTE: "false",
  // Match secure session cookies in the production browser server and test identities.
  ...(browser ? { NODE_ENV: "production" } : {}),
  // Exercise the production guard even when the local opt-in is present.
  LOCAL_SKIP_EMAIL_VERIFICATION: "true",
  REQUIRE_EMAIL_VERIFICATION: passwordOnly ? "false" : "",
  TEST_PASSWORD_ONLY: passwordOnly ? "1" : "0",
  TEST_LOCAL_AUTH: localAuth ? "1" : "0",
  SCAN_MAX_BYTES: "5242880", SCAN_MAX_PIXELS: "16000000", SCAN_MAX_EDGE: "1600", SCAN_TIMEOUT_MS: "30000",
  COVER_ART_ENABLED: process.argv[2] === "e2e" && process.env.TEST_COVER_ART === "true" ? "true" : "false",
  MUSICBRAINZ_CREDITS_FETCH: browser ? "true" : "false",
  MUSICBRAINZ_CREDITS_DISPLAY: browser ? "true" : "false",
  MUSICBRAINZ_CONNECTIONS: browser ? "true" : "false",
  MUSICBRAINZ_USER_AGENT: "", MUSICBRAINZ_CACHE_TTL_SECONDS: "",
  AI_CREDENTIALS_ENCRYPTION_KEY: randomBytes(32).toString("hex"),
  OPENAI_API_KEY: "test-only", OPENAI_MODEL: "test-model",
  GEMINI_API_KEY: process.argv[2] === "e2e" ? "test-only" : "",
  GEMINI_MODEL: process.argv[2] === "e2e" ? "test-model" : "",
  HOSTED_AI_ENABLED: "true", HOSTED_SCAN_LIMIT_PER_DAY: "1",
  HOSTED_DAILY_BUDGET_MICRO_USD: "10", HOSTED_REQUEST_MAX_MICRO_USD: "5",
  AI_ENRICHMENT_PAUSED: "false", VOCABULARY_LEGACY_SCORING: "false",
  AI_REQUEST_TIMEOUT_MS: "1000",
  DATABASE_URL: `postgresql://deeg:${encodeURIComponent(password)}@127.0.0.1:5433/${db}`,
  BETTER_AUTH_URL: "http://127.0.0.1:3100",
  BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
  GOOGLE_CLIENT_ID: passwordOnly ? "" : "test.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: passwordOnly ? "" : "test-only",
  RESEND_API_KEY: localAuth || passwordOnly ? "" : "test-only",
  RESEND_FROM: localAuth || passwordOnly ? "" : "test@example.invalid",
};
function run(...args) {
  return new Promise((resolve, reject) => {
    const child = spawn("pnpm", args, { env, stdio: "inherit" });
    child.on("error", reject);
    child.on("exit", (code) => resolve(code ?? 1));
  });
}

await admin.connect();
try {
  await admin.query(`CREATE DATABASE "${db}"`);
  try {
    process.exitCode = localAuth || browser
      ? await run("db:migrate") || await run("vocabulary:seed") || await run("exec", "playwright", "test")
      : await run("exec", "vitest", "run", "tests/integration");
  } finally {
    await admin.query(`DROP DATABASE "${db}" WITH (FORCE)`);
  }
} finally {
  await admin.end();
}
