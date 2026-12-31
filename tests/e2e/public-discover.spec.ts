import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { testAuth } from "../test-auth";

test.skip(process.env.PUBLIC_DISCOVER_ENABLED !== "true", "Run with PUBLIC_DISCOVER_ENABLED=true");

test("guest directory, canonical profile and sign-in return keep digs private", async ({ page, baseURL }) => {
  const { pool, register, auth } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  const path = "/discover/shops/sound-room";
  try {
    await (await register(email, password))();
    await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country,phone,active) values
      (gen_random_uuid(),'sound-room','Sound Room','12 Road','West','Athens','GR','+302123456789',true),
      (gen_random_uuid(),'closed-shop','Closed Shop','11 Road','West','Athens','GR',null,false),
      (gen_random_uuid(),'johns-test-shop-skg','Test Branch','13 Road','West','Athens','GR',null,true)
      on conflict (slug) do nothing`);
    const privateRequests: string[] = [];
    page.on("request", req => {
      if (new URL(req.url()).pathname.startsWith("/api/shops")) privateRequests.push(req.url());
    });
    // A previous test may have warmed the directory before this insert.
    await expect.poll(async () => (await (await page.request.get("/discover/shops")).text()).includes("Sound Room"),
      { timeout: 40000, intervals: [3000] }).toBe(true);
    await page.goto("/");
    await page.getByRole("link", { name: "Discover", exact: true }).click();
    await page.getByRole("link", { name: /Browse record shops/ }).click();
    await page.getByRole("combobox", { name: "Search record shops" }).fill("Athens");
    await page.getByRole("option", { name: /Sound Room/ }).click();
    await page.getByRole("link", { name: /Sound Room/ }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { name: "Sound Room" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Directions" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Share shop" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const response = await page.request.get(path + "?status=want");
    const html = await response.text();
    expect(html).toContain("Sound Room");
    expect(html).toContain('rel="canonical" href="' + baseURL + path + '"');
    expect(html).not.toMatch(/Your discoveries here|lastScan|302123456789|Test Branch|Closed Shop/);
    expect(response.headers()["cache-control"]).toContain("no-store");
    for (const slug of ["closed-shop", "johns-test-shop-skg", "unknown-shop"]) {
      expect((await page.request.get("/discover/shops/" + slug)).status()).toBe(404);
    }
    expect(privateRequests).toEqual([]);
    await page.getByRole("link", { name: "Start digging" }).click();
    await expect(page).toHaveURL("/sign-in?shop=sound-room");
    await page.route("**/api/auth/sign-in/email", async route => {
      const result = await auth.api.signInEmail({ body: route.request().postDataJSON(),
        headers: new Headers({ origin: baseURL! }), asResponse: true });
      await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: await result.text() });
    });
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { name: "Your discoveries here" })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem("deeg-active-shop"))).toBeNull();
    await page.route("**/api/shops", route => route.fulfill({ status: 503 }));
    // The guest journey and signed-in reload share the Discover request budget.
    const reloadResponse = await page.reload();
    if (reloadResponse?.status() === 429) {
      await new Promise(resolve => setTimeout(resolve, 1000 * Number(reloadResponse.headers()["retry-after"])));
      await page.reload();
    }
    await expect(page.getByText("Couldn’t load your activity. Retry")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Sound Room" })).toBeVisible();
  } finally {
    await pool.end();
  }
});

test("rapid refreshes across Discover paths share a budget", async ({ request }, info) => {
  test.skip(info.project.name !== "desktop" || !!process.env.DISCOVER_CLIENT_IP_HEADER);
  const responses = await Promise.all(Array.from({ length: 16 }, (_, index) =>
    request.get((index % 2 ? "/discover" : "/discover/shops/sound-room") + "?page=" + index, {
      headers: { "X-Forwarded-For": "192.0.2." + index },
    })));
  const throttled = responses.filter(response => response.status() === 429);
  expect(throttled.length).toBeGreaterThan(0);
  expect(throttled[0].headers()["retry-after"]).toBe("1");
  expect(throttled[0].headers()["cache-control"]).toContain("no-store");
  expect((await request.get("/api/shops")).status()).toBe(401);
});
