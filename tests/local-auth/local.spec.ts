import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test.describe("before hydration", () => {
  test.use({ javaScriptEnabled: false });

  test("sign-in cannot submit credentials in the URL", async ({ page }) => {
    await page.goto("/sign-in");
    await expect(page.locator("form")).toHaveAttribute("method", "post");
    await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
    await page.getByLabel("Email").fill("demo@example.invalid");
    await page.getByLabel("Password").fill(randomUUID());
    await page.getByLabel("Password").press("Enter");
    await expect(page).toHaveURL(/\/sign-in$/);
  });
});

test("password signup and login work without mail", async ({ page }) => {
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  await page.goto("/sign-in");
  await expect(page.getByText("Forgot password?")).toHaveCount(0);
  expect((await page.request.get("/api/settings")).status()).toBe(401);
  await page.getByText("Create account").click();
  await page.getByLabel("Name").fill("Local");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/home$/, { timeout: 15000 });
  await page.goto("/settings");
  await expect(
    page.getByRole("heading", { name: "Providers" }),
  ).toBeVisible();
  await expect(page.getByText(email)).toHaveCount(0);
  await expect(page.getByText("To do: Verify your email")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await page.getByRole("link", { name: "Profile" }).press("Enter");
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByText("Email verified")).toHaveCount(0);
  await expect(page.getByText("Send verification email")).toHaveCount(0);
  await page.getByRole("button", { name: "Sign out" }).press("Enter");
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Email").fill(email);
  const signIn = page.getByRole("button", { name: "Sign in", exact: true });
  await page.getByLabel("Password").fill(randomUUID());
  await signIn.click();
  const error = page.getByRole("alert").filter({ hasText: "Sign-in failed" });
  await expect(error).toBeVisible();
  await expect(error).toHaveText("Sign-in failed. Check your email and password.");
  await page.getByLabel("Password").fill(password);
  await signIn.click();
  await expect(page).toHaveURL(/\/home$/);
  expect((await page.request.get("/api/settings")).status()).toBe(200);
});
