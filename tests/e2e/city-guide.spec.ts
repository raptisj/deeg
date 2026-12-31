import { expect, test } from "@playwright/test";
import { testAuth } from "../test-auth";

const path = "/discover/cities/thessaloniki-gr";
const secondPath = "/discover/cities/porto-portugal";
const enabled = process.env.PUBLIC_DISCOVER_ENABLED === "true";

test("city guide stays private until enabled", async ({ request }) => {
  test.skip(enabled);
  expect((await request.get(path)).status()).toBe(404);
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain(path);
});

test("city guide links public shops by neighbourhood and retires after closure", async ({ page, baseURL }, info) => {
  test.skip(!enabled);
  test.setTimeout(120000);
  const { pool } = testAuth();
  try {
    await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country,active) values
      (gen_random_uuid(),'north-wax','North Wax','1 Quay','Port','Thessaloniki','Greece',true),
      (gen_random_uuid(),'harbour','Harbour','2 Quay','Port','SKG','GR',true),
      (gen_random_uuid(),'tower','Tower','1 Tower','Old Town','Θεσσαλονίκη','Ελλάδα',true),
      (gen_random_uuid(),'other-country','Other Country','5 Quay','Port','Thessaloniki','USA',true),
      (gen_random_uuid(),'porto-one','Porto One','1 Street','Baixa','Porto','Portugal',true),
      (gen_random_uuid(),'porto-two','Porto Two','2 Street','Baixa','Porto','Portugal',true),
      (gen_random_uuid(),'porto-three','Porto Three','3 Street','Baixa','Porto','Portugal',true),
      (gen_random_uuid(),'closed-wax','Closed Wax','6 Quay','Port','Thessaloniki','GR',false)
      on conflict (slug) do update set active=excluded.active`);
    const sitemap = async () => (await page.request.get("/sitemap.xml")).text();
    await expect.poll(sitemap, { timeout: 42000, intervals: [3000] }).toContain(baseURL + path);
    const xml = await sitemap();
    expect(xml).toContain(baseURL + "/discover/shops/north-wax");
    expect(xml).toContain(baseURL + secondPath);
    expect(xml).not.toMatch(/closed-wax|johns-test-shop-skg|cities\/thessaloniki-usa/);
    await page.goto("/discover");
    await expect(page.getByRole("link", { name: /Porto record shops/ })).toHaveAttribute("href", secondPath);
    const search = page.getByRole("searchbox", { name: "Search city guides" });
    const porto = page.getByRole("link", { name: /Porto record shops/ });
    const thessaloniki = page.getByRole("link", { name: /Thessaloniki record shops/ });
    await search.fill("  PÓRTO  ");
    await expect(porto).toBeVisible();
    await expect(thessaloniki).toHaveCount(0);
    await search.fill("greece");
    await expect(porto).toHaveCount(0);
    await expect(thessaloniki).toBeVisible();
    await search.fill("unknown-city-000");
    await expect(page.getByText("No city guides match your search.")).toBeVisible();
    await expect(page.getByRole("link", { name: /Browse record shops/ })).toBeVisible();
    await search.clear();
    await expect(porto).toBeVisible();
    await thessaloniki.click();
    await expect(page).toHaveURL(path);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", baseURL + path);
    await expect(page.getByRole("button", { name: "Share guide" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Directions" })).toHaveCount(3);
    await expect(page.getByText(/Other Country|Closed Wax/)).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const jump = page.getByRole("combobox", { name: "Jump to a neighbourhood" });
    await jump.click();
    await page.getByRole("option", { name: "Port" }).click();
    await expect(page).toHaveURL(path + "#area-1");
    await expect(page.getByRole("heading", { name: "Port", exact: true })).toBeInViewport();
    await expect(page.getByRole("heading", { name: "Old Town" })).toBeVisible();
    await page.getByRole("link", { name: "North Wax" }).click();
    await expect(page.getByRole("heading", { name: "Other shops in Thessaloniki" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Harbour/ })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Tower/ })).toBeVisible();
    await expect(page.getByRole("link", { name: "Walking route to Tower" })).toHaveAttribute("href",
      "https://www.google.com/maps/dir/?api=1&origin=1+Quay%2C+Thessaloniki%2C+Greece&destination=1+Tower%2C+Thessaloniki%2C+Greece&travelmode=walking");
    await page.getByRole("link", { name: /Explore the Thessaloniki guide/ }).click();
    await page.getByRole("link", { name: "All shops", exact: true }).click();
    await expect(page).toHaveURL("/discover/shops");
    await expect(page.getByRole("link", { name: /Explore the .* guide/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Other Country/ })).toBeVisible();
    const nav = page.getByRole("navigation", { name: "Shop directory" });
    const back = await nav.getByRole("link", { name: "Discover" }).boundingBox();
    const guides = nav.getByRole("link", { name: "View guides" });
    const box = await guides.boundingBox();
    expect(box!.y).toBeCloseTo(back!.y, 0);
    expect(box!.x).toBeGreaterThan(back!.x + back!.width);
    await guides.click();
    await expect(page).toHaveURL("/discover#guides-heading");
    await expect(page.getByRole("heading", { name: "City guides" })).toBeInViewport();
    if (info.project.name === "mobile") {
      await pool.query("update shops set active=false where slug='tower'");
      // Next can load the sitemap and page in separate modules with independent 30s caches.
      await expect.poll(async () => {
        const xml = await sitemap();
        return xml.includes(secondPath) && xml.includes("/discover/shops/north-wax") &&
          !xml.includes("/discover/shops/tower") && !xml.includes(path) &&
          (await page.request.get(path)).status() === 404;
      }, { timeout: 42000, intervals: [3000] }).toBe(true);
      await page.goto("/discover");
      await expect(page.getByRole("link", { name: /Thessaloniki record shops/ })).toHaveCount(0);
      await page.getByRole("link", { name: /Porto record shops/ }).click();
      await expect(page.getByRole("heading", { name: "Record shops in Porto" })).toBeVisible();
      await expect(page.getByText("City guide · Portugal")).toBeVisible();
      await expect(jump).toHaveCount(0);
    }
  } finally {
    await pool.end();
  }
});
