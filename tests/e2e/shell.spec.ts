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

  test("root opens Discover and primary navigation fits the screen", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/discover$/);
    await expect(page.getByRole("button", { name: /scanning/i })).toBeDisabled();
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
