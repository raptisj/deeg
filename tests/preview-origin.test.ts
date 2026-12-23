import { afterEach, expect, test, vi } from "vitest";

const host = "deeg-123.preview.example.com";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

test.each([
  ["development", host, `https://${host}`, [host]],
  ["production", host, `https://${host}`, undefined],
  ["development", undefined, "http://localhost:3000", undefined],
  ["development", host, "https://other.example.com", undefined],
  ["development", host, `http://${host}`, undefined],
  ["development", "*.example.com", "https://*.example.com", undefined],
  ["development", "example.com/path", "https://example.com/path", undefined],
] as const)("preview host in %s with %s and %s", async (mode, hostname, origin, expected) => {
  vi.stubEnv("NODE_ENV", mode);
  vi.stubEnv("CODEX_PREVIEW_HOST", hostname);
  vi.stubEnv("BETTER_AUTH_URL", origin);
  const { default: config } = await import("../next.config");
  expect(config.allowedDevOrigins).toEqual(expected);
});
