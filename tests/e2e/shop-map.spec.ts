import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { testAuth } from "../test-auth";
import { login } from "./login";

const guest = process.env.PUBLIC_DISCOVER_ENABLED === "true";
const path = guest ? "/discover/shops" : "/discover";
test.use({
  serviceWorkers: "block",
  launchOptions: { args: ["--enable-unsafe-swiftshader"] },
});

test("filtered record shop map, overlapping pins, profile return and tile failure", async ({
  page,
  baseURL,
}) => {
  test.setTimeout(80000);
  const { pool, register, auth } = testAuth();
  const traffic: string[] = [];
  let fail = false;
  try {
    for (const [slug, name, lat] of [
      ["wax-first", "Wax First", 38],
      ["wax-second", "Wax Second", 38],
      ["wax-missing", "Wax Missing", null],
    ] as const) {
      await pool.query(
        `insert into shops (id,slug,name,address,neighbourhood,city,country,latitude,longitude,
        location_source,location_verified_at) values(gen_random_uuid(),$1,$2,$3,'Centre','Athens','Greece',
        $4,$5,$6,$7) on conflict (slug) do nothing`,
        [
          slug,
          name,
          slug + " Street",
          lat,
          lat && 23,
          lat && "manual",
          lat && new Date(),
        ],
      );
    }
    await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country)
      values(gen_random_uuid(),'wax-north','Wax North','1 North','Centre','Patras','Greece')
      on conflict (slug) do nothing`);
    await page.route("https://tiles.openfreemap.org/**", (route) => {
      traffic.push(route.request().url());
      if (fail) return route.fulfill({ status: 503 });
      return route.fulfill({
        json: {
          version: 8,
          sources: {},
          layers: [
            {
              id: "land",
              type: "background",
              paint: { "background-color": "#eeede9" },
            },
          ],
        },
      });
    });
    if (guest) {
      await expect
        .poll(
          async () =>
            (await (await page.request.get(path)).text()).includes("Wax First"),
          { timeout: 40000, intervals: [3000] },
        )
        .toBe(true);
    } else {
      const email = randomUUID() + "@example.com",
        password = randomUUID();
      await (
        await register(email, password)
      )();
      await login(page, email, password, baseURL!, auth);
      await page.route("**/api/shops", async (route) => {
        const response = await route.fetch();
        const rows = await response.json();
        const first = rows.find(
          (row: { slug: string }) => row.slug === "wax-first",
        );
        Object.assign(first, {
          lastScan: "2026-03-05T12:00:00Z",
          discoveries: 7,
          wanted: 2,
        });
        await route.fulfill({ response, json: rows });
      });
    }
    await page.goto(path);
    await expect(page.getByRole("link", { name: /Wax First/ })).toBeVisible();
    expect(traffic).toEqual([]);
    await page.getByRole("combobox", { name: "Filter by city" }).click();
    await page.getByRole("option", { name: "Athens", exact: true }).click();
    await expect(
      page.getByRole("combobox", { name: "Filter by city" }),
    ).toBeFocused();
    const requests: string[] = [];
    page.on("request", (req) => {
      if (new URL(req.url()).pathname.startsWith("/api/shops"))
        requests.push(req.url());
    });
    const search = page.getByRole("combobox", { name: /Search .*shops/ });
    if (!(await search.isVisible()))
      await page.getByRole("button", { name: "Search shops" }).click();
    await search.fill("C");
    const suggestions = page.getByRole("listbox", { name: "Matching shops" });
    await expect(suggestions).toHaveCount(0);
    await search.press("e");
    await expect(suggestions.getByRole("option")).toHaveCount(3);
    await expect(suggestions).not.toContainText("Wax North");
    await search.press("Escape");
    await expect(suggestions).toHaveCount(0);
    await expect(search).toHaveValue("Ce");
    await search.press("ArrowDown");
    await search.press("Enter");
    await expect(search).toHaveValue("Wax First");
    await expect(page.getByRole("link", { name: /Wax Second/ })).toHaveCount(0);
    await search.fill("Wax");
    const toggle = page.getByRole("group", { name: "Shop view" });
    await toggle.getByText("Map").click();
    await expect(page).toHaveURL(path + "?view=map");
    await expect(page.getByText("2 of 3")).toHaveCount(0);
    const reset = page.getByRole("button", { name: "Show all results" });
    await expect(reset).toHaveText("");
    await expect(reset.locator("svg")).toBeVisible();
    await reset.click();
    const canvas = page.locator(".maplibregl-canvas");
    const bounds = (await canvas.boundingBox())!;
    const filters = page.locator("[data-map-filters]");
    const searchRow = (await filters.boundingBox())!;
    const city = page.getByRole("combobox", { name: "Filter by city" });
    const collapsed = !(await city.isVisible());
    if (collapsed) await page.getByRole("button", { name: "Close shop search" }).click();
    const field = (await city.boundingBox())!;
    expect(field.y).toBeGreaterThanOrEqual(bounds.y);
    expect(field.y - bounds.y).toBeLessThanOrEqual(12);
    const zoom = (await page.getByRole("button", { name: "Zoom in" }).boundingBox())!;
    expect(zoom.y).toBeGreaterThan(field.y + field.height);
    if (page.viewportSize()!.width < 768) {
      expect(bounds.x).toBe(0);
      expect(bounds.width).toBe(page.viewportSize()!.width);
      expect(field.x).toBe((await reset.boundingBox())!.x);
      expect(searchRow.x).toBe(field.x);
      expect(searchRow.x + searchRow.width).toBe(zoom.x + zoom.width);
    }
    await city.click();
    await page.getByRole("option", { name: "Athens", exact: true }).click();
    if (collapsed) {
      await page.getByRole("button", { name: "Search shops" }).click();
      await search.fill("Wax");
      await search.press("Escape");
    }
    const cluster = page.getByRole("button", { name: "2 shops together" });
    await cluster.click();
    // A second activation at the zoom limit opens the branch chooser.
    await expect
      .poll(
        async () => {
          if (
            !(await page.getByText("Shops at this location").isVisible()) &&
            (await cluster.isVisible())
          )
            await cluster.click({ timeout: 1000 }).catch(() => {});
          return page.getByText("Shops at this location").isVisible();
        },
        { intervals: [500] },
      )
      .toBe(true);
    await page.getByRole("button", { name: /Wax First/ }).click();
    const dialog = page.getByRole("dialog", { name: "Wax First" });
    await expect(dialog.getByText("Directions")).toHaveAttribute(
      "href",
      /wax-first\+Street/,
    );
    await expect(dialog).not.toContainText("Start digging");
    await page.keyboard.press("Escape");
    await search.fill("Wa");
    const first = suggestions.getByRole("option", {
      name: /Wax First.*wax-first Street/,
    });
    if (page.viewportSize()!.width < 768) await first.tap();
    else await first.click();
    await expect(search).toHaveValue("Wax First");
    await expect(suggestions).toHaveCount(0);
    expect(requests).toEqual([]);
    const pin = page.getByRole("button", { name: "Wax First", exact: true });
    await expect(page.getByText("1 of 1", { exact: true })).toHaveCount(0);
    await pin.press("Enter");
    await expect(dialog).toBeFocused();
    if (guest) await expect(dialog).not.toContainText("Last dig");
    else await expect(dialog).toContainText("7 discoveries · 2 wanted");
    await expect(pin).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.getByRole("link", { name: "© OpenStreetMap contributors" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await dialog.getByText("View shop").click();
    await page.getByRole("link", { name: /^(Back to )?Record shops$/ }).click();
    await expect(page).toHaveURL(path + "?view=map");
    await expect(search).toHaveValue("Wax First");
    await expect(pin).toBeVisible();
    await search.fill("Wax");
    await search.fill("Wax Missing");
    await expect(
      page.getByText("No verified locations for these shops."),
    ).toBeVisible();
    await toggle.getByText("List").click();
    await expect(page.getByRole("link", { name: /Wax Missing/ })).toBeVisible();
    await search.fill("Wax First");
    fail = true;
    await toggle.getByText("Map").click();
    await expect(page.getByText(/Map unavailable/)).toBeVisible();
    fail = false;
    await page.getByRole("button", { name: "Retry", exact: true }).click();
    await expect(pin).toBeVisible();
    expect([...new Set(traffic)]).toEqual([
      "https://tiles.openfreemap.org/styles/positron",
    ]);
    expect(
      await page.evaluate(() => localStorage.getItem("deeg-active-shop")),
    ).toBeNull();
    await page.evaluate(() => window.dispatchEvent(new Event("offline")));
    await page.getByRole("button", { name: "Show List" }).click();
    await expect(page.getByRole("link", { name: /Wax First/ })).toBeVisible();
    await page.evaluate(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = new Proxy(original, {
        apply(target, canvas, args) {
          return String(args[0]).includes("webgl")
            ? null
            : Reflect.apply(target, canvas, args);
        },
      });
    });
    await toggle.getByText("Map").click();
    await expect(page.getByText(/Map unavailable/)).toBeVisible();
  } finally {
    await pool.end();
  }
});
