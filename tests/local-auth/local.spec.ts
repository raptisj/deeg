import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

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
  await expect(page).toHaveURL(/\/discover$/);
  await page.goto("/settings");
  await expect(
    page.getByRole("heading", { name: "AI providers" }),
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
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/discover$/);
  expect((await page.request.get("/api/settings")).status()).toBe(200);
});
