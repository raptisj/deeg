import { test, expect } from "@playwright/test";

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
  await page.getByRole("link", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page.getByText("Back to Discover").click();
  await expect(page).toHaveURL(/\/discover$/);
});

test("album shell displays no supplied identifier or private data", async ({ page }) => {
  await page.goto("/albums/untrusted-id");
  await expect(page.getByRole("heading", { name: "Album details" })).toBeVisible();
  await expect(page.locator("main")).not.toContainText("untrusted-id");
});
