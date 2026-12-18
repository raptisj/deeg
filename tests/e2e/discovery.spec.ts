import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { testAuth } from "../test-auth";

test("personal discovery rejects anonymous requests before validation", async ({ request }) => {
  for (const [method, path] of [["GET", "scans"], ["DELETE", "scans/bad"], ["GET", "bookmarks"],
    ["POST", "bookmarks"], ["DELETE", "bookmarks/bad"]]) {
    const response = await request.fetch("/api/" + path, { method });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});

test("distinct sessions sync history and bookmarks while another account stays isolated", async ({ page, browser, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const second = await browser.newPage({ baseURL, viewport: { width: 390, height: 800 } });
  const foreign = await browser.newPage({ baseURL });
  const origin = baseURL!;
  const headers = { origin };
  const password = randomUUID();
  const email = randomUUID() + "@example.com";
  const other = randomUUID() + "@example.com";
  async function login(device: Page, address: string) {
    // Use independent Better Auth sessions without consuming the shared server login limit.
    await device.route("**/api/auth/sign-in/email", async (route) => {
      const result = await auth.handler(new Request(route.request().url(), {
        method: "POST", headers: { origin, "content-type": "application/json" }, body: route.request().postData(),
      }));
      await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: await result.text() });
    }, { times: 1 });
    await device.goto("/sign-in");
    await device.getByLabel("Email").fill(address);
    await device.getByLabel("Password").fill(password);
    await device.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(device).toHaveURL(/\/discover$/);
  }

  try {
    await (await register(email, password))();
    await (await register(other, password))();
    await login(page, email);
    await login(second, email);
    await login(foreign, other);
    const albumId = randomUUID();
    const group = randomUUID();
    const url = "https://musicbrainz.org/release-group/" + group;
    await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
      values ($1,$2,'Night Sky','Blue Moon','{}',$3,now())`, [albumId, group, { source: "musicbrainz", entity: "release-group", url }]);
    const { rows } = await pool.query(`insert into scans (user_id,album_id,status,scanned_at,idempotency_key)
      select id,$1,'completed',now(),gen_random_uuid() from "user" where email=$2 returning id`, [albumId, email]);
    const scan = "/api/scans/" + rows[0].id;
    const api = "/api/bookmarks";
    const data = { albumId };
    expect((await page.request.get("/api/scans?limit=0")).status()).toBe(400);
    expect((await page.request.get(api + "?userId=fake")).status()).toBe(400);
    expect((await page.request.post(api, { data, headers: { origin: "https://example.invalid" } })).status()).toBe(403);
    expect((await page.request.post(api, { data: { ...data, userId: "fake" }, headers })).status()).toBe(400);
    expect((await page.request.delete(scan, { headers: { origin: "https://example.invalid" } })).status()).toBe(403);
    expect((await page.request.delete(scan, { headers, data })).status()).toBe(400);
    await second.goto("/bookmarks");
    await expect(second.getByText(/Bookmark an album from/)).toBeVisible();
    await page.goto("/discover");
    await expect(page.getByText("Scanned just now")).toBeVisible();
    await page.getByRole("link", { name: /Night Sky/ }).click();
    const saved = page.waitForResponse((response) => response.url().endsWith(api) && response.request().method() === "POST");
    const adding = Promise.withResolvers<void>();
    await page.route("**/api/bookmarks", async route => {
      await adding.promise;
      await route.continue();
    }, { times: 1 });
    const bookmark = page.getByRole("button", { name: "Bookmark album" });
    await bookmark.click();
    await expect(bookmark).toHaveAttribute("aria-busy", "true");
    await expect(bookmark.locator("svg.animate-spin")).toBeVisible();
    await expect(bookmark).toBeDisabled();
    const toast = page.locator('[data-slot="toast"]');
    await expect(toast).toHaveCount(0);
    adding.resolve();
    const response = await saved;
    expect(response.status()).toBe(201);
    expect(response.headers()["cache-control"]).toContain("no-store");
    await expect(page.getByRole("button", { name: "Remove bookmark" })).toBeVisible();
    await expect(toast).toHaveText("Album bookmarked.");
    await expect(toast).toBeInViewport({ ratio: 1 });
    if (page.viewportSize()!.width < 768) {
      const box = (await toast.boundingBox())!;
      const nav = page.getByRole("navigation", { name: "Primary" });
      expect(box.y + box.height).toBeLessThanOrEqual((await nav.boundingBox())!.y);
    }
    await toast.getByRole("button", { name: "Dismiss notification" }).click();
    await expect(toast).toHaveCount(0);
    const repeat = await second.request.post(api, { data, headers });
    expect(repeat.status()).toBe(200);
    expect(await repeat.json()).toEqual(await response.json());
    const mark = api + "/" + (await response.json()).id;
    await page.route("**" + mark, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await page.getByRole("button", { name: "Remove bookmark" }).click();
    await expect(toast).toHaveText("Couldn’t update bookmark.");
    await expect(page.getByRole("button", { name: "Remove bookmark" })).toBeEnabled();
    expect((await foreign.request.post(api, { headers, data })).status()).toBe(404);
    for (const path of [mark, scan]) expect((await foreign.request.delete(path, { headers })).status()).toBe(404);
    for (const path of [api, "/api/scans"]) expect(await (await foreign.request.get(path)).json()).toEqual({ items: [], nextCursor: null });
    const cover = "https://coverartarchive.org/release-group/" + group + "/front-500";
    await pool.query(`update albums set artwork_url=$2, artwork_source='cover-art-archive',
      artwork_status='available', artwork_checked_at=now() where id=$1`, [albumId, cover]);
    for (const device of [page, second]) {
      await device.route(cover, route => route.fulfill({
        contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>',
      }));
    }
    await second.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(second.getByRole("link", { name: /Night Sky/ })).toHaveCount(1);

    async function expectThumbnail(device: Page) {
      const row = device.getByRole("link", { name: /Night Sky/ });
      if (process.env.COVER_ART_ENABLED === "true") {
        const image = row.locator("img");
        await expect(image).toHaveAttribute("src", cover);
        await expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
        await expect(image).toHaveJSProperty("naturalWidth", 50);
        await expect(image).toHaveCSS("width", "48px");
      } else {
        await expect(row.locator("svg.rounded-full")).toBeVisible();
      }
    }
    await expectThumbnail(second);
    await page.goto("/discover");
    await expectThumbnail(page);
    await page.goto("/history");
    await expect(page.getByText("Scanned just now")).toBeVisible();
    await expectThumbnail(page);
    if (process.env.COVER_ART_ENABLED === "true") {
      const failed = page.waitForResponse(cover);
      await page.route(cover, route => route.fulfill({ status: 404 }));
      await page.reload();
      expect((await failed).status()).toBe(404);
      await expect(page.getByRole("link", { name: /Night Sky/ }).locator("svg")).toBeVisible();
    }
    await page.getByLabel("Artist or album").fill("missing");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText(/No matches/)).toBeVisible();
    await page.getByLabel("Artist or album").fill("blue");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByRole("button", { name: /Delete scan of/ }).click();
    await page.getByRole("button", { name: "Confirm delete" }).click();
    await expect(page.getByText(/No matches/)).toBeVisible();
    await expect(toast).toHaveText("Scan deleted.");
    await second.reload();
    await second.getByRole("link", { name: /Night Sky/ }).click();
    await expect(second.getByText("Scan this album again")).toBeVisible();
    const blocked = await second.request.post("/api/albums/" + albumId + "/insights", {
      headers: { ...headers, "Idempotency-Key": randomUUID() }, data: {},
    });
    expect(blocked.status()).toBe(409);
    expect((await blocked.json()).error.code).toBe("SCAN_REQUIRED");
    await second.goto("/bookmarks");
    await second.getByLabel("Artist or album").fill("sky");
    await second.getByRole("button", { name: "Search" }).click();
    await expect(second.getByRole("button", { name: "Clear" })).toBeVisible();
    expect(await second.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await second.getByRole("button", { name: /Remove bookmark for/ }).click();
    await expect(second.getByText(/No matches/)).toBeVisible();
    await expect(second.locator('[data-slot="toast"]')).toHaveText("Bookmark removed.");
    expect((await page.request.get("/api/albums/" + albumId)).status()).toBe(404);
    await page.goto("/bookmarks");
    await expect(page.getByText(/Bookmark an album from/)).toBeVisible();

    await test.step("library skeletons distinguish new results, pagination and background refresh", async () => {
      const item = {
        id: randomUUID(), albumId: randomUUID(), title: "Night Sky", artist: "Blue Moon",
        firstReleaseDate: null, artworkUrl: null, timestamp: new Date().toISOString(),
      };
      const skeletons = page.locator('main li[aria-hidden="true"]');
      const album = page.getByRole("link", { name: /Night Sky/ });
      const more = page.getByRole("button", { name: "Load more" });
      let gate = Promise.withResolvers<void>();
      await page.route(url => url.pathname === "/api/bookmarks", async route => {
        const params = new URL(route.request().url()).searchParams;
        await gate.promise;
        if (params.has("q")) return route.fulfill({ status: 503, json: {} });
        const json = params.has("cursor")
          ? { items: [], nextCursor: null }
          : { items: [item], nextCursor: "next" };
        await route.fulfill({ json });
      });
      await page.goto("/bookmarks");
      await expect(skeletons).toHaveCount(3);
      await expect(page.getByText("Updating…")).toHaveClass(/sr-only/);
      gate.resolve();
      await expect(more).toBeEnabled();
      await expect(album.locator("time")).toHaveText("Saved just now");

      gate = Promise.withResolvers<void>();
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await expect(more).toBeDisabled();
      await expect(album).toBeVisible();
      await expect(skeletons).toHaveCount(0);
      gate.resolve();
      await expect(more).toBeEnabled();

      gate = Promise.withResolvers<void>();
      await more.click();
      await expect(skeletons).toHaveCount(3);
      await expect(album).toBeVisible();
      gate.resolve();
      await expect(skeletons).toHaveCount(0);
      await expect(more).toHaveCount(0);

      gate = Promise.withResolvers<void>();
      await page.getByLabel("Artist or album").fill("Blue");
      await page.getByRole("button", { name: "Search" }).click();
      await expect(skeletons).toHaveCount(3);
      await expect(album).toHaveCount(0);
      gate.resolve();
      await expect(page.getByRole("main").getByRole("alert")).toContainText("Couldn’t load your list");
      await expect(skeletons).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Retry" })).toBeEnabled();
    });
  } finally {
    await Promise.all([pool.end(), second.close(), foreign.close()]);
  }
});
