import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { testAuth } from "../test-auth";
import { login } from "./login";

test.use({ serviceWorkers: "block" });

test("shop filters stay reachable while browsing 300 shops", async ({ page, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  try {
    await (await register(email, password))();
    await login(page, email, password, baseURL!, auth);
    const shops = Array.from({ length: 300 }, (_, i) => ({
      id: randomUUID(), slug: "shop-" + i, name: "Records " + String(i).padStart(3, "0"),
      address: "Street " + i, neighbourhood: "Centre", city: i % 2 ? "Athens" : "Patras",
      country: "GR", contacts: {}, lastScan: i === 0 ? new Date().toISOString() : null,
      discoveries: i === 0 ? 1 : 0, wanted: 0,
    }));
    await page.route("**/api/shops", route => route.fulfill({ json: shops }));
    await page.goto(process.env.PUBLIC_DISCOVER_ENABLED === "true" ? "/discover/shops" : "/discover");
    const city = page.getByRole("combobox", { name: "Filter by city" });
    await expect(city).toBeVisible();
    const links = page.getByRole("link", { name: /Records [0-9]/ });
    const more = page.getByRole("button", { name: "Show more", exact: true });
    await expect(links).toHaveCount(26);
    await expect(links.first()).toContainText("Records 000");
    await expect(page.getByText("25 of 299 shops")).toBeVisible();
    await more.click();
    await expect(links).toHaveCount(51);
    await expect(page.getByText("50 of 299 shops")).toBeVisible();
    await expect.poll(async () => (await city.boundingBox())!.y).toBeLessThan(16);
    await expect(city).toBeInViewport();
    await city.click();
    await page.getByRole("option", { name: "Athens", exact: true }).click();
    await expect(links).toHaveCount(25);
    await expect(page.getByRole("link", { name: /Records 001/ })).toBeInViewport();
    await page.evaluate(() => window.scrollBy(0, 900));
    const search = page.getByRole("combobox", { name: "Search shops" });
    if (!(await search.isVisible())) await page.getByRole("button", { name: "Search shops" }).click();
    await expect(search).toBeInViewport();
    await search.fill("299");
    await page.getByRole("option", { name: /Records 299/ }).click();
    await expect(more).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Records 299/ })).toBeInViewport();
  } finally {
    await pool.end();
  }
});
