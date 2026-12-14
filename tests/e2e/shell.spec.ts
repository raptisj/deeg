import sharp from "sharp";
import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { testAuth } from "../test-auth";

test("anonymous users cannot access any dashboard page", async ({ page }) => {
  for (const path of ["/", "/history", "/discover", "/bookmarks", "/settings", "/albums/example"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await page.getByText("Create account").click();
  await expect(page.getByLabel("Name")).toBeVisible();
  await page.getByText("Back to sign in").click();
  await page.getByText("Forgot password?").click();
  await expect(page.getByRole("button", { name: "Send reset link" })).toBeVisible();
});

test.describe("verified account", () => {
  test.beforeEach(async ({ page }) => {
    const { register, pool } = testAuth();
    const email = randomUUID() + "@example.com";
    const password = randomUUID();
    try {
      await (await register(email, password))();
    } finally {
      await pool.end();
    }
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/discover$/);
  });

  test("metadata search validates the query and fails closed without a configured contact", async ({ page }) => {
    for (const query of ["", "q=+", "q=one&q=two", "artist=one", "q=one&userId=other", "q=one&title=two"]) {
      const response = await page.request.get("/api/albums/search?" + query);
      expect(response.status()).toBe(400);
      expect((await response.json()).error.code).toBe("INVALID_INPUT");
    }
    const response = await page.request.get("/api/albums/search?artist=A&title=B");
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.json()).toMatchObject({
      requestId: response.headers()["x-request-id"], error: { code: "UNAVAILABLE", retryable: true },
    });
  });

  test("AI settings enforce origin and ownership and persist explicit billing selection", async ({ page }) => {
    await page.goto("/settings");
    const headers = { origin: new URL(page.url()).origin };
    const data = { preferredProvider: "openai", billingMode: "hosted" };
    const request = page.request;
    await expect(page.getByText("No provider selected.")).toBeVisible();
    await expect(page.getByLabel("OpenAI API key")).toHaveAttribute("type", "password");
    expect((await request.patch("/api/settings", { data, headers: { origin: "https://example.invalid" } })).status()).toBe(403);
    expect((await request.patch("/api/settings", { data: { ...data, userId: "other" }, headers })).status()).toBe(400);
    expect((await request.patch("/api/settings", { data: { ...data, billingMode: "byok" }, headers })).status()).toBe(409);
    const invalid = await request.post("/api/providers/credentials", {
      data: { provider: "unknown", apiKey: "invalid fixture" }, headers,
    });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toMatchObject({ error: { code: "INVALID_INPUT" }, requestId: expect.any(String) });
    expect((await invalid.text()).includes("invalid fixture")).toBe(false);
    const providers = await request.get("/api/providers");
    expect(providers.headers()["cache-control"]).toContain("no-store");
    expect(await providers.json()).toEqual([
      { provider: "openai", byok: true, hosted: true, hasCredential: false },
      { provider: "gemini", byok: false, hosted: false, hasCredential: false },
    ]);
    await page.getByRole("button", { name: "Use hosted" }).click();
    await expect(page.getByText("Selected: OpenAI · Hosted")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Selected: OpenAI · Hosted")).toBeVisible();
    expect(await (await request.get("/api/settings")).json()).toEqual(data);
    expect(await (await request.get("/api/usage")).json()).toMatchObject({ used: 0, limit: 1 });
    expect((await request.delete("/api/providers/credentials/openai", { headers })).status()).toBe(204);
  });

  test("root opens Discover and primary navigation fits the screen", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole("button", { name: "Take photo" })).toBeVisible();
    await expect(page.getByLabel("Camera image")).toHaveAttribute("capture", "environment");
    await expect(page.getByLabel("Gallery image")).not.toHaveAttribute("capture");
    const buffer = await sharp({ create: { width: 48, height: 48, channels: 3, background: "blue" } }).png().toBuffer();
    const file = { name: "fixture.png", mimeType: "image/png", buffer };
    const headers = { origin: new URL(page.url()).origin, "Idempotency-Key": randomUUID() };
    expect((await page.request.post("/api/scans", {
      headers: { ...headers, origin: "https://example.invalid" }, multipart: { image: file },
    })).status()).toBe(403);
    expect((await page.request.post("/api/scans", {
      headers, multipart: { image: { ...file, mimeType: "image/jpeg" } },
    })).status()).toBe(400);
    await page.getByLabel("Gallery image").setInputFiles(file);
    const started = page.waitForResponse((response) => response.url().endsWith("/api/scans"));
    await page.getByRole("button", { name: "Scan cover" }).click();
    const result = await (await started).json();
    expect(result).toMatchObject({ status: "failed", error: { code: "AI_NOT_CONFIGURED" } });
    expect((await page.request.get("/api/scans/" + result.id)).status()).toBe(200);
    const retry = page.waitForResponse((response) => response.url().endsWith("/retry"));
    await page.getByRole("button", { name: /Retry recognition/ }).click();
    expect((await (await retry).json()).id).toBe(result.id);
    const item = { musicbrainzId: randomUUID(), artist: "Example", title: "Test", firstReleaseDate: "1971" };
    await page.route("**/api/albums/search?*", (route) => route.fulfill({ json: { candidates: [item] } }));
    await page.route("**/api/scans/*/confirm", (route) => {
      expect(route.request().postDataJSON()).toEqual({ query: "Test", musicbrainzId: item.musicbrainzId });
      return route.fulfill({ json: {
        ...result, status: "completed", verified: item, albumId: randomUUID(), error: null, retry: null,
      } });
    });
    await page.getByLabel("Search by artist or album").fill("Test");
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await page.getByRole("button", { name: /Test.*Example/ }).click();
    await expect(page.getByText("Scan saved")).toBeVisible();
    await page.getByRole("button", { name: "Scan another cover" }).click();
    await expect(page.getByRole("button", { name: "Take photo" })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Primary" });
    for (const name of ["History", "Bookmarks", "Discover"]) {
      const link = nav.getByRole("link", { name });
      await expect(link).toBeInViewport({ ratio: 1 });
      await link.click();
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      await expect(link).toHaveAttribute("aria-current", "page");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });

  test("keyboard users can skip navigation and reach settings and sign-in", async ({ page }) => {
    await page.goto("/discover");
    await page.keyboard.press("Tab");
    await expect(page.getByText("Skip to content")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Take photo" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Choose image" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByText("View history")).toBeFocused();
    await page.getByRole("link", { name: "Settings" }).press("Enter");
    await expect(page.getByText(/@example.com/)).toBeVisible();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("album shell displays no supplied identifier or private data", async ({ page }) => {
    await page.goto("/albums/untrusted-id");
    await expect(page.getByRole("heading", { name: "Album details" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText("untrusted-id");
  });
});

test("auth endpoints reject foreign POST origins and unsupported actions", async ({ request }) => {
  const response = await request.post("/api/auth/sign-in/social", {
    headers: { origin: "https://example.invalid" }, data: { provider: "google" },
  });
  expect(response.status()).toBe(403);
  expect((await request.get("/api/auth/list-sessions")).status()).toBe(404);
});

test("signup and recovery forms work with captured verification and reset mail", async ({ page }) => {
  const { pool, auth, inbox } = testAuth();
  const email = randomUUID() + "@example.com";
  try {
    // Use the same Better Auth instance configuration with an in-memory sender
    // for the two mail-producing requests. Links go to the production build.
    await page.route(/\/api\/auth\/(sign-up\/email|request-password-reset)$/, async (route) => {
      const req = route.request();
      const response = await auth.handler(new Request(req.url(), {
        method: "POST",
        headers: { "content-type": "application/json", origin: new URL(req.url()).origin },
        body: req.postData(),
      }));
      await route.fulfill({ status: response.status, contentType: "application/json", body: await response.text() });
    });
    await page.goto("/sign-in");
    await page.getByText("Create account").click();
    await page.getByLabel("Name").fill("Test");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("New password").fill(randomUUID());
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("status")).toContainText("verification link");
    await page.goto(inbox.get(email)!);
    await expect(page.getByRole("status")).toContainText("Email verified");
    inbox.clear();
    await page.getByText("Forgot password?").click();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("check your inbox");
    await page.goto(inbox.get(email)!);
    await page.getByLabel("New password").fill(randomUUID());
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.getByRole("status")).toContainText("Password updated");
    await expect(page).toHaveURL(/\/sign-in$/);
  } finally {
    await pool.end();
  }
});


test("AI endpoints require authentication", async ({ request }) => {
  for (const [method, path] of [
    ["GET", "providers"], ["GET", "settings"], ["PATCH", "settings"], ["GET", "usage"],
    ["DELETE", "providers/credentials/openai"], ["POST", "providers/credentials"],
  ]) {
    const response = await request.fetch("/api/" + path, { method });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe("UNAUTHORIZED");
  }
});

test("anonymous users cannot search metadata", async ({ request }) => {
  const response = await request.get("/api/albums/search?q=test");
  expect(response.status()).toBe(401);
  expect((await response.json()).error.code).toBe("UNAUTHORIZED");
});

test("scan endpoints reject anonymous requests before parsing any input", async ({ request }) => {
  const path = "/api/scans/" + randomUUID();
  for (const [method, url] of [["POST", "/api/scans"], ["GET", path], ["POST", path + "/confirm"], ["POST", path + "/retry"]]) {
    const response = await request.fetch(url, { method });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
