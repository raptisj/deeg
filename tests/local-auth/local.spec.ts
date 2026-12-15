import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";

test("local signup and login work without mail while Settings reminds the owner", async ({ page }) => {
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  await page.goto("/sign-in");
  await expect(page.getByText("Forgot password?")).toHaveCount(0);
  expect((await page.request.get("/api/settings")).status()).toBe(401);
  await page.getByText("Create account").click();
  await page.getByLabel("Name").fill("Local");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("New password").fill(password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/discover$/);
  await page.goto("/settings");
  await expect(page.getByText("To do: Verify your email")).toBeVisible();
  await expect(page.getByText(/Set up Resend/)).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/discover$/);
  expect((await page.request.get("/api/settings")).status()).toBe(200);
});
