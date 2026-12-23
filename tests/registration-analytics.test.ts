import { afterEach, expect, test, vi } from "vitest";
import { getAuth } from "../src/lib/auth";

const send = vi.hoisted(() => vi.fn());
vi.mock("@logsnag/node", () => ({ LogSnag: class { track = send; } }));
vi.mock("../src/db", async () => {
  const { Pool } = await import("pg");
  return { getPool: () => new Pool() };
});

afterEach(() => {
  vi.unstubAllEnvs();
  send.mockClear();
});

test.each([
  ["email", { path: "/sign-up/email" }],
  ["google", { path: "/callback/:id", params: { id: "google" } }],
] as const)("checks the newly created %s user before a session exists", async (method, context) => {
  vi.stubEnv("BETTER_AUTH_URL", "https://example.test");
  vi.stubEnv("BETTER_AUTH_SECRET", crypto.randomUUID());
  vi.stubEnv("DATABASE_URL", "postgresql://localhost/test");
  vi.stubEnv("LOGSNAG_TOKEN", "test-only");
  vi.stubEnv("LOGSNAG_PROJECT", "test");
  vi.stubEnv("ANALYTICS_EXCLUDED_EMAILS", "excluded@example.test");
  vi.stubEnv("NODE_ENV", "production");

  const after = getAuth().options.databaseHooks.user.create.after;
  const hookContext = context as Parameters<typeof after>[1];
  const user = { id: "created", name: "Test", emailVerified: false, createdAt: new Date(), updatedAt: new Date() };
  await after({ ...user, email: "Excluded@example.test" }, hookContext);
  expect(send).not.toHaveBeenCalled();
  await after({ ...user, email: "allowed@example.test" }, hookContext);
  expect(send).toHaveBeenCalledExactlyOnceWith({
    channel: "users", event: "User registered", user_id: "created", tags: { method }, notify: false,
  });
});
