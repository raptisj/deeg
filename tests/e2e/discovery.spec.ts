import { login } from "./login";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { testAuth } from "../test-auth";

const directoryPath = process.env.PUBLIC_DISCOVER_ENABLED === "true" ? "/discover/shops" : "/discover";

test("personal discovery rejects anonymous requests before validation", async ({ request }) => {
  for (const [method, path] of [["GET", "digs?view=home"], ["GET", "shops"], ["GET", "shops/bad/scans"], ["GET", "albums/bad/shops"], ["POST", "albums/bad/shops"], ["PATCH", "scans/bad"], ["GET", "scans"], ["DELETE", "scans/bad"], ["GET", "library"],
    ["POST", "analytics"], ["POST", "library"], ["PATCH", "library/bad"], ["DELETE", "library/bad"]]) {
    const response = await request.fetch("/api/" + path, { method });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});

test.describe("navigation and manual discovery", () => {
  // Keep the mock search responses under Playwright's control across navigations.
  test.use({ serviceWorkers: "block" });

  test("navigation and filters slide the active highlight unless motion is reduced", async ({ page, baseURL }) => {
    const { pool, auth, register } = testAuth();
    const email = randomUUID() + "@example.com";
    const password = randomUUID();
    try {
      await (await register(email, password))();
      await login(page, email, password, baseURL!, auth);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await expect(page.getByText("Your confirmed scans will appear here.")).toBeVisible();
      // Inspect at selection time so slow test runners can't miss a short animation.
      await page.evaluate(() => {
        new MutationObserver(records => {
          for (const { target } of records) {
            if (!(target instanceof HTMLElement) || !target.matches('[aria-current="page"], [aria-pressed="true"]')) continue;
            const sliding = target.getAnimations({ subtree: true }).some(({ effect }) =>
              effect instanceof KeyframeEffect && effect.getKeyframes().some(frame => frame.transform),
            );
            target.dataset.sliding = String(sliding);
          }
        }).observe(document.body, { subtree: true, attributeFilter: ["aria-current", "aria-pressed"] });
      });

      const library = page.getByRole("link", { name: "Library", exact: true });
      await library.click();
      await expect(library).toHaveAttribute("data-sliding", "true");
      const filters = page.getByRole("group", { name: "Filter library" });
      const want = filters.getByRole("button", { name: "Want" });
      await want.click();
      await expect(want).toHaveAttribute("data-sliding", "true");

      await page.emulateMedia({ reducedMotion: "reduce" });
      const have = filters.getByRole("button", { name: "Have" });
      await have.click();
      await expect(have).toHaveAttribute("data-sliding", "false");

      await page.getByRole("link", { name: "Profile", exact: true }).click();
      await page.getByRole("link", { name: "History", exact: true }).click();
      const views = page.getByRole("group", { name: "History view" });
      const digs = views.getByRole("button", { name: "Digs" });
      const scans = views.getByRole("button", { name: "All" });
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await digs.click();
      await expect(digs).toHaveAttribute("data-sliding", "true");
      await scans.click();
      await expect(scans).toHaveAttribute("data-sliding", "true");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await digs.click();
      await expect(digs).toHaveAttribute("data-sliding", "false");
      await test.step("one search merges matches and verification enters History before an optional Library save", async () => {
        await page.goto("/home");
        const group = randomUUID();
        const title = "Moon " + group.slice(0, 8);
        const url = "https://musicbrainz.org/release-group/" + group;
        await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
          values ($1,$2,$3,'Artist','{}',$4,now())`, [randomUUID(), group, title, { source: "musicbrainz", entity: "release-group", url }]);
        const match = { musicbrainzId: group, title, artist: "Artist", firstReleaseDate: null };
        let searches = 0;
        await page.route("**/api/albums/search?*", route => {
          if (++searches === 1) return route.fulfill({ status: 503, json: {} });
          return route.fulfill({ json: { candidates: [match, { ...match, musicbrainzId: randomUUID(), title: "Another" }] } });
        });
        await page.getByRole("button", { name: "Search by artist or album" }).click();
        const modal = page.getByRole("dialog", { name: "Search by artist or album" });
        await modal.getByRole("searchbox").fill(title);
        await modal.getByRole("button", { name: "Search", exact: true }).click();
        const verify = modal.getByRole("button", { name: "Verify " + title + " by Artist" });
        await expect(verify).toBeVisible();
        await expect(modal.getByRole("alert")).toContainText("Some results couldn’t load.");
        await modal.getByRole("button", { name: "Try again" }).click();
        await expect.poll(() => searches).toBe(2);
        await expect(modal.getByRole("listitem")).toHaveCount(2);
        await expect(modal).not.toContainText(/Deeg|MusicBrainz/i);
        expect((await (await page.request.get("/api/scans")).json()).items).toHaveLength(0);
        await verify.click();
        await expect(modal.getByText("Added to History", { exact: true })).toBeVisible();
        expect((await (await page.request.get("/api/library")).json()).items).toHaveLength(0);
        expect((await (await page.request.get("/api/scans")).json()).items).toMatchObject([{ title, manualSearch: true }]);
        await modal.getByRole("button", { name: "Add to Library · " + title }).click();
        await page.getByRole("button", { name: /Want Save for later/ }).click();
        await expect(modal.getByRole("button", { name: /Want · Change library/ })).toBeVisible();
        await modal.getByRole("button", { name: "Close search" }).click();
        await page.getByRole("link", { name: "View history" }).click();
        await expect(page.getByText(/Verified by search/)).toBeVisible();
        await expect(page.getByRole("button", { name: /Edit shop/ })).toBeVisible();
        await page.getByRole("button", { name: "Delete search for " + title }).click();
        await page.getByRole("button", { name: "Confirm delete" }).click();
        await expect(page.getByText("Search deleted.", { exact: true })).toBeVisible();
        const { items } = await (await page.request.get("/api/library")).json();
        expect(items).toMatchObject([{ title, status: "want" }]);
        const shopId = randomUUID();
        const name = "Records " + shopId.slice(0, 8);
        await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country)
          values ($1,$2,$3,'1 Road','North','City','GR')`, [shopId, shopId, name]);
        const generation = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/insights"));
        await page.goto("/albums/" + items[0].albumId);
        expect((await generation).headers()["idempotency-key"]).toBe("automatic");
        const discovered = page.locator("#discovered-at");
        const savedAt = new Date(items[0].timestamp).toISOString();
        await expect(discovered.getByText("No shop", { exact: true })).toBeVisible();
        await expect(discovered.locator("time")).toHaveAttribute("datetime", savedAt);
        await expect(discovered.locator("time")).toHaveText(await page.evaluate(timestamp =>
          new Date(timestamp).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "medium" }), savedAt));
        await expect(discovered.getByRole("link", { name: /View dig/ })).toHaveCount(0);
        await page.getByRole("button", { name: "Add shop" }).click();
        await page.getByRole("button", { name: new RegExp(name) }).click();
        await expect(page.getByRole("link", { name: /View dig/ })).toBeVisible();
        await expect(discovered.locator("time")).toHaveAttribute("datetime", savedAt);
        await page.getByRole("button", { name: "Edit shop" }).click();
        await page.getByRole("button", { name: "Remove shop" }).click();
        await expect(page.getByRole("button", { name: "Add shop" })).toBeVisible();
        await expect(page.getByRole("link", { name: /View dig/ })).toHaveCount(0);
        expect((await (await page.request.get("/api/scans")).json()).items).toMatchObject([{ title, shop: null }]);
      });
    } finally {
      await pool.end();
    }
  });
});

test("distinct sessions sync history and library while another account stays isolated", async ({ page, browser, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const second = await browser.newPage({ baseURL, viewport: { width: 390, height: 800 } });
  const foreign = await browser.newPage({ baseURL });
  const origin = baseURL!;
  const headers = { origin };
  const password = randomUUID();
  const email = randomUUID() + "@example.com";
  const other = randomUUID() + "@example.com";
  try {
    await (await register(email, password))();
    await (await register(other, password))();
    await login(page, email, password, origin, auth);
    await login(second, email, password, origin, auth);
    await login(foreign, other, password, origin, auth);
    const albumId = randomUUID();
    const group = randomUUID();
    const url = "https://musicbrainz.org/release-group/" + group;
    await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
      values ($1,$2,'Night Sky','Blue Moon','{}',$3,now())`, [albumId, group, { source: "musicbrainz", entity: "release-group", url }]);
    const { rows } = await pool.query(`insert into scans (user_id,album_id,status,scanned_at,idempotency_key)
      select id,$1,'completed',now(),gen_random_uuid() from "user" where email=$2 returning id`, [albumId, email]);
    const scan = "/api/scans/" + rows[0].id;
    expect((await foreign.request.get("/api/digs?view=detail&anchor=" + rows[0].id)).status()).toBe(404);
    expect((await page.request.get("/api/digs?view=home&userId=x")).status()).toBe(400);
    const api = "/api/library";
    const data = { albumId, status: "want" };
    expect((await foreign.request.patch(scan, { headers, data: { shopId: null } })).status()).toBe(404);
    expect((await page.request.patch(scan, { headers: { origin: "https://example.invalid" }, data: { shopId: null } })).status()).toBe(403);
    expect((await page.request.patch(scan, { headers, data: { shopId: null, userId: "other" } })).status()).toBe(400);
    expect((await page.request.get(api + "?status=bad")).status()).toBe(400);
    expect((await page.request.get("/api/scans?status=have")).status()).toBe(400);
    expect((await page.request.get("/api/scans?limit=0")).status()).toBe(400);
    expect((await page.request.get(api + "?userId=fake")).status()).toBe(400);
    expect((await page.request.post(api, { data, headers: { origin: "https://example.invalid" } })).status()).toBe(403);
    expect((await page.request.post(api, { data: { ...data, userId: "fake" }, headers })).status()).toBe(400);
    expect((await page.request.delete(scan, { headers: { origin: "https://example.invalid" } })).status()).toBe(403);
    expect((await page.request.delete(scan, { headers, data })).status()).toBe(400);
    await second.goto("/library");
    await expect(second.getByText(/Add an album from/)).toBeVisible();
    await page.goto("/home");
    await expect(page.getByText("Scanned just now")).toBeVisible();
    await page.getByRole("link", { name: /Night Sky/ }).click();
    const saved = page.waitForResponse((response) => response.url().endsWith(api) && response.request().method() === "POST");
    const adding = Promise.withResolvers<void>();
    await page.route("**/api/library", async route => {
      await adding.promise;
      await route.continue();
    }, { times: 1 });
    const addButton = page.getByRole("button", { name: "Add to Library" });
    const drawer = page.getByRole("dialog");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await addButton.click();
    await expect(drawer).toHaveCSS("animation-name", "none");
    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await addButton.click();
    await expect(drawer).toHaveCSS("animation-name",
      page.viewportSize()!.width < 768 ? "library-slide-up" : "library-dialog-in");
    await page.getByRole("button", { name: /Want Save for later/ }).click();
    await expect(addButton).toHaveAttribute("aria-busy", "true");
    await expect(addButton.locator("svg.animate-spin")).toBeVisible();
    await expect(addButton).toBeDisabled();
    const toast = page.locator('[data-slot="toast"]');
    await expect(toast).toHaveCount(0);
    adding.resolve();
    const response = await saved;
    expect(response.status()).toBe(201);
    expect(response.headers()["cache-control"]).toContain("no-store");
    await expect(page.getByRole("button", { name: /Want · Change library/ })).toBeVisible();
    await expect(toast).toHaveText("Saved to Want.");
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
    const savedId = (await response.json()).id;
    const mark = api + "/" + savedId;
    expect((await foreign.request.patch(mark, { headers, data: { status: "have" } })).status()).toBe(404);
    expect((await page.request.patch(mark, { headers, data: { status: "bad" } })).status()).toBe(400);
    await page.route("**" + mark, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await page.getByRole("button", { name: /Want · Change library/ }).click();
    await page.getByRole("button", { name: "Remove from Library" }).click();
    await expect(toast).toHaveText("Couldn’t update your library.");
    await expect(page.getByRole("button", { name: /Want · Change library/ })).toBeEnabled();
    expect((await foreign.request.post(api, { headers, data })).status()).toBe(404);
    for (const path of [mark, scan]) expect((await foreign.request.delete(path, { headers })).status()).toBe(404);
    for (const path of [api, "/api/scans"]) expect(await (await foreign.request.get(path)).json()).toEqual({ items: [], nextCursor: null });
    const cover = "https://coverartarchive.org/release-group/" + group + "/front-500";
    await pool.query(`update albums set artwork_url=$2, artwork_source='cover-art-archive',
      artwork_status='available', artwork_checked_at=now() where id=$1`, [albumId, cover]);
    const artworkPath = "/api/albums/" + albumId + "/artwork";
    expect((await foreign.request.get(artworkPath)).status()).toBe(404);
    const artwork = await page.request.get(artworkPath);
    expect(artwork.status()).toBe(200);
    expect(artwork.headers()["cache-control"]).toContain("no-store");
    expect(await artwork.json()).toEqual({
      artworkUrl: process.env.COVER_ART_ENABLED === "true" ? cover : null,
    });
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
    await page.goto("/home");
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
    await expect(second.getByText("Scan this album")).toHaveCount(0);
    await expect(second.getByRole("button", { name: "Retry insights" })).toBeVisible();
    await expect(second.getByRole("button", { name: "Add shop" })).toBeVisible();
    const assignment = "/api/albums/" + albumId + "/shops";
    const branch = { libraryItemId: savedId, shopId: randomUUID() };
    expect((await foreign.request.post(assignment, { headers, data: branch })).status()).toBe(404);
    expect((await second.request.post(assignment, { headers, data: { ...branch, userId: email } })).status()).toBe(400);
    expect((await second.request.post(assignment, { headers: { origin: "https://example.invalid" }, data: branch })).status()).toBe(403);
    expect((await (await second.request.get("/api/scans")).json()).items).toHaveLength(0);
    await second.goto("/library");
    await second.getByLabel("Artist or album").fill("sky");
    await second.getByRole("button", { name: "Search" }).click();
    await expect(second.getByRole("button", { name: "Clear" })).toBeVisible();
    expect(await second.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    const selector = second.getByRole("button", { name: /Want · Change library/ });
    await expect(selector.locator(".lucide-chevron-down")).toBeVisible();
    const albumLink = second.getByRole("link", { name: /Night Sky/ });
    const albumBottom = await albumLink.evaluate(link => link.getBoundingClientRect().bottom);
    expect(await selector.evaluate(button => button.getBoundingClientRect().top)).toBeGreaterThanOrEqual(albumBottom);
    await selector.click();
    const editLibrary = second.getByRole("dialog", { name: "Edit Library" });
    const wantOption = editLibrary.getByRole("button", { name: /Want Save for later/, pressed: true });
    await expect(wantOption).toHaveCSS("background-color", "rgb(255, 113, 75)");
    await editLibrary.getByRole("button", { name: "Cancel" }).click();
    await second.getByRole("button", { name: "Want", exact: true }).click();
    const move = second.getByRole("button", { name: /I have this · Night Sky/ });
    await expect(move).toBeVisible();
    expect(await move.evaluate(button => button.getBoundingClientRect().top))
      .toBeGreaterThanOrEqual(await albumLink.evaluate(link => link.getBoundingClientRect().bottom));
    const notice = second.locator('[data-slot="toast"]');
    await second.route("**" + mark, route => route.fulfill({ status: 503, json: {} }), { times: 1 });
    await move.click();
    await expect(notice).toHaveText("Couldn’t update your library.");
    await expect(move).toBeEnabled();
    await move.click();
    await expect(second.getByRole("dialog")).toHaveCount(0);
    await expect(second.getByText(/No matches/)).toBeVisible();
    await expect(notice).toContainText("Moved to Have.");
    await notice.getByRole("button", { name: "Undo" }).click();
    await expect(move).toBeEnabled();
    await expect(notice).toHaveText("Saved to Want.");
    await expect(second.getByLabel("Artist or album")).toHaveValue("sky");
    await move.click();
    await expect(second.getByText(/No matches/)).toBeVisible();
    await second.getByRole("button", { name: "Have", exact: true }).click();
    await expect(second.getByLabel("Artist or album")).toHaveValue("sky");
    const moreOptions = second.getByRole("button", { name: "More options for Night Sky" });
    await second.setViewportSize({ width: 360, height: 740 });
    await expect(moreOptions).toBeVisible();
    expect(await moreOptions.evaluate(button => button.getBoundingClientRect().left))
      .toBeGreaterThanOrEqual(await albumLink.evaluate(link => link.getBoundingClientRect().right));
    await page.goto("/bookmarks");
    await expect(page).toHaveURL(/\/library$/);
    await page.getByRole("link", { name: /Night Sky/ }).click();
    await expect(page.getByRole("button", { name: /Have · Change library/ })).toBeVisible();
    await moreOptions.click();
    const haveOption = editLibrary.getByRole("button", { name: /Have I own this album/, pressed: true });
    await expect(haveOption).toHaveCSS("background-color", "rgb(255, 113, 75)");
    await expect(editLibrary.getByRole("button", { name: /Want Save for later/, pressed: false })).toBeVisible();
    await second.getByRole("button", { name: "Remove from Library" }).click();
    await expect(second.getByText(/No matches/)).toBeVisible();
    await expect(second.locator('[data-slot="toast"]')).toHaveText("Removed from Library.");
    expect((await page.request.get("/api/albums/" + albumId)).status()).toBe(404);
    await page.goto("/library");
    await expect(page.getByText(/Add an album from/)).toBeVisible();

    await test.step("library skeletons distinguish new results, pagination and background refresh", async () => {
      const item = {
        id: randomUUID(), albumId: randomUUID(), title: "Night Sky", artist: "Blue Moon",
        status: "want", firstReleaseDate: null, artworkUrl: null, timestamp: new Date().toISOString(),
      };
      const skeletons = page.locator('main li[aria-hidden="true"]');
      const album = page.getByRole("link", { name: /Night Sky/ });
      const more = page.getByRole("button", { name: "Load more" });
      let gate = Promise.withResolvers<void>();
      await page.route(url => url.pathname === "/api/library", async route => {
        const params = new URL(route.request().url()).searchParams;
        await gate.promise;
        if (params.has("q")) return route.fulfill({ status: 503, json: {} });
        const json = params.has("cursor")
          ? { items: [], nextCursor: null }
          : { items: [item], nextCursor: "next" };
        await route.fulfill({ json });
      });
      await page.goto("/library");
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

test("History and Library restore loaded batches and scroll on reload and album return", async ({ page, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  try {
    await (await register(email, password))();
    await login(page, email, password, baseURL!, auth);
    await pool.query(`
      with seed as (
        select n, gen_random_uuid() as mbid from generate_series(1, 67) n
      ), records as (
        insert into albums (musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
        select mbid, 'Record ' || n, case when n=67 then 'Other' else 'Blue & Gold' end, '{}',
          jsonb_build_object('source','musicbrainz','entity','release-group',
            'url','https://musicbrainz.org/release-group/' || mbid), now()
        from seed returning id,title
      ), owned as (
        select records.id, records.title, u.id as owner from records cross join "user" u where u.email=$1
      ), saved as (
        insert into library_items (user_id,album_id,status)
        select owner,id,(case when title='Record 66' then 'want' else 'have' end)::library_status from owned
      )
      insert into scans (user_id,album_id,status,scanned_at,idempotency_key)
        select owner,id,'completed',now(),gen_random_uuid() from owned
    `, [email]);

    for (const name of ["Library", "History"]) {
      const library = name === "Library";
      await page.goto("/" + name.toLowerCase());
      if (library) await page.getByRole("button", { name: "Have", exact: true }).click();
      const search = page.getByLabel("Artist or album");
      await search.fill("Blue & Gold");
      await page.getByRole("button", { name: "Search" }).click();
      const more = page.getByRole("button", { name: "Load more" });
      const links = page.getByRole("link", { name: /Record \d+/ });
      const progress = library ? "of 65 albums" : "of 66 entries";
      await expect(page.getByText("Showing 20 " + progress)).toBeVisible();
      await more.click();
      await expect(links).toHaveCount(40);
      await more.click();
      await expect(page.getByText("Showing 60 " + progress)).toBeVisible();
      await expect(page).toHaveURL(/page=3$/);
      const url = page.url();
      const album = links.nth(53);
      await album.evaluate(node => node.scrollIntoView({ block: "center" }));
      const offset = () => page.evaluate(() => window.scrollY);
      const y = await offset();
      expect(y).toBeGreaterThan(1000);
      async function restored() {
        await expect(page).toHaveURL(url);
        await expect(links).toHaveCount(60);
        await expect(search).toHaveValue("Blue & Gold");
        if (library) await expect(page.getByRole("button", { name: "Have", exact: true })).toHaveAttribute("aria-pressed", "true");
        await expect.poll(offset).toBeCloseTo(y, 0);
        await expect(album).toBeInViewport();
      }
      await page.reload();
      await restored();
      await album.click();
      const back = page.getByRole("link", { name: "Back to " + name });
      await expect(back).toBeVisible();
      await page.goBack();
      await restored();
      await album.click();
      await back.click();
      await restored();
      await more.click();
      await expect(links).toHaveCount(library ? 65 : 66);
      await expect(page).toHaveURL(/page=4$/);
      await page.getByRole("button", { name: "Back to top" }).click();
      await expect.poll(offset).toBe(0);
      await page.getByRole("button", { name: "Clear" }).click();
      await expect(links).toHaveCount(20);
      await expect(page).toHaveURL(library ? /library\?status=have$/ : /history$/);
    }
  } finally {
    await pool.end();
  }
});

async function checkShopFilters(page: Page) {
  const shops = ["Thessaloniki", "Athens", "Athens"].map((city, i) => ({
    id: randomUUID(), slug: "store-" + i, name: ["North Records", "Blue Vinyl", "South Records"][i],
    address: "Road " + i, neighbourhood: "Centre", city, country: "GR", contacts: {},
    lastScan: i < 2 ? new Date().toISOString() : null, discoveries: i < 2 ? 1 : 0, wanted: 0,
  }));
  await page.route("**/api/shops", route => route.fulfill({ json: shops }));
  await page.goto(directoryPath);
  const city = page.getByRole("combobox", { name: "Filter by city" });
  const search = page.getByLabel("Search shops", { exact: true }).and(page.locator("input"));
  const mobile = page.viewportSize()!.width < 768;
  const open = page.getByRole("button", { name: "Search shops", exact: true });
  async function startSearch() {
    await city.focus();
    await expect(city).toHaveCSS("outline-style", "none");
    await expect(city).toHaveCSS("box-shadow", /rgb\(32, 33, 31\) 0px 0px 0px 2px/);
    if (mobile) {
      await expect(search).toBeHidden();
      await open.click();
      await expect(search).toBeFocused();
      await expect(city).toBeHidden();
      await expect(page.getByText("Searching in Athens")).toBeVisible();
    } else {
      await expect(open).toBeHidden();
      await expect(city).toBeVisible();
    }
    await expect(search).toHaveValue("");
  }
  if (mobile) await city.tap();
  else await city.click();
  await expect(page.getByRole("option")).toHaveText(["All cities", "Athens", "Thessaloniki"]);
  const athens = page.getByRole("option", { name: "Athens" });
  if (mobile) {
    await athens.tap();
  } else {
    await expect(page.getByRole("option", { name: "All cities" })).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await expect(athens).toBeFocused();
    await page.keyboard.press("Enter");
  }
  await expect(city).toHaveText("Athens");
  await city.click();
  await page.keyboard.press("Escape");
  await expect(city).toBeFocused();
  await expect(city).toHaveText("Athens");
  await expect(page.getByText("North Records")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Recent shops · 1" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Other shops · 1" })).toBeVisible();
  await startSearch();
  await search.fill("north");
  await expect(page.getByText("No matching shops.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).click();
  await search.fill("vinyl");
  await expect(page.getByText("South Records")).toHaveCount(0);
  if (mobile) {
    await page.getByRole("button", { name: "Close shop search" }).click();
    await expect(city).toHaveText("Athens");
    await expect(page.getByText("South Records")).toBeVisible();
    await startSearch();
    await search.fill("vinyl");
  }
  await page.reload();
  await expect(city).toHaveText("Athens");
  await startSearch();
  await page.goto("/home");
  await page.getByRole("button", { name: "Choose shop" }).click();
  await expect(city).toHaveText("Athens");
  if (!mobile) await expect(search).not.toBeFocused();
  await startSearch();
  await search.fill("blue");
  await page.getByRole("button", { name: /Blue Vinyl/ }).click();
  const active = page.getByRole("button", { name: /Digging at Blue Vinyl/ });
  await active.click();
  if (mobile) await expect(open).toBeVisible();
  else await expect(search).toHaveValue("");
  await city.click();
  await page.getByRole("option", { name: "Thessaloniki" }).click();
  await expect(page.getByRole("button", { name: /North Records/ })).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(active).toBeVisible();
  await page.goto(directoryPath);
  await expect(city).toHaveText("Thessaloniki");
  await city.click();
  await page.getByRole("option", { name: "All cities" }).click();
  await expect(page.getByRole("button", { name: "Start digging" })).toHaveCount(3);
  await page.unroute("**/api/shops");
  await page.goto("/home");
  await page.getByRole("button", { name: "Clear", exact: true }).click();
}

test("switch shops without reassigning an unfinished cover and correct History independently", async ({ page, baseURL }, info) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  const a = randomUUID();
  const b = randomUUID();
  const first = "First Independent Records and Rare Vinyl " + info.project.name;
  const second = "Second " + info.project.name;
  try {
    await (await register(email, password))();
    for (const [id, name] of [[a, first], [b, second]]) {
      await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country)
        values ($1,$2,$3,'1 Road','West','Test','GR')`, [id, id, name]);
    }
    await page.route("**/api/settings", route => route.fulfill({
      json: { preferredProvider: "openai", billingMode: "hosted" },
    }));
    await login(page, email, password, baseURL!, auth);
    await expect(page.getByText("1 scan left today")).toBeVisible();
    await expect(page.getByText("1 scan left today")).toHaveCSS("color", "rgb(255, 254, 250)");
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    const branch = (name: string) => page.getByRole("dialog").getByRole("button", { name: new RegExp(name) });
    async function checkShopControl(label: string) {
      const control = button(label);
      await expect(control).toHaveCSS("border-width", "0px 0px 1px");
      const shop = await control.boundingBox();
      const camera = await button("Take photo").boundingBox();
      expect(camera!.y - shop!.y - shop!.height).toBeCloseTo(24);
    }
    await test.step("Share city filters and keep shop searches temporary", () => checkShopFilters(page));
    await checkShopControl("Choose shop");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/shops", route => route.fulfill({
      json: Array.from({ length: 30 }, (_, i) => ({
        id: randomUUID(), slug: "shop-" + i, name: "Shop " + i, address: "Street " + i,
        neighbourhood: "Centre", city: "City", country: "GR", contacts: {},
        lastScan: null, discoveries: 0, wanted: 0,
      })),
    }), { times: 1 });
    await button("Choose shop").click();
    const heading = page.getByRole("heading", { name: "Where are you digging?" });
    const cancel = button("Cancel");
    await expect(branch("Shop 0")).toBeInViewport();
    await expect(page.getByRole("combobox", { name: "Filter by city" })).toHaveCount(0);
    await expect(branch("Shop 29")).not.toBeInViewport();
    const top = await heading.boundingBox();
    const bottom = await cancel.boundingBox();
    await branch("Shop 29").scrollIntoViewIfNeeded();
    await expect(branch("Shop 29")).toBeInViewport();
    await expect(branch("Shop 0")).not.toBeInViewport();
    expect(await heading.boundingBox()).toEqual(top);
    expect(await cancel.boundingBox()).toEqual(bottom);
    await cancel.click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await button("Choose shop").press("Enter");
    await branch(first).click();
    await expect(button("Digging at " + first)).toBeVisible();
    await checkShopControl("Digging at " + first);
    if (page.viewportSize()!.width < 768) {
      const active = button("Digging at " + first);
      const name = active.getByText(first, { exact: true });
      await expect(name).toHaveCSS("white-space", "nowrap");
      await expect(name).toHaveCSS("text-overflow", "ellipsis");
      expect((await name.boundingBox())!.y).toBeGreaterThan(
        (await active.getByText("Digging at").boundingBox())!.y,
      );
      await expect(button("Clear")).toBeInViewport({ ratio: 1 });
    }
    const buffer = await sharp({ create: { width: 48, height: 48, channels: 3, background: "blue" } }).png().toBuffer();
    await page.getByLabel("Gallery image").setInputFiles({ name: "cover.png", mimeType: "image/png", buffer });
    await expect(page.getByAltText("Selected cover")).toBeVisible();
    await page.reload();
    await button("Digging at " + first).click();
    await branch(second).click();
    const draft = page.getByRole("region", { name: "Unfinished scan" });
    await expect(draft).toContainText(first);
    await page.route("**/api/scans", async route => {
      const body = route.request().postDataBuffer()!;
      expect(body.includes(a)).toBe(true);
      expect(body.includes(b)).toBe(false);
      await route.fulfill({ status: 400, json: { error: { code: "INVALID_SHOP", message: "Unavailable", retryable: false } } });
    });
    await draft.getByRole("button", { name: "Scan cover" }).click();
    await button("Change cover shop").click();
    await button("Use no shop").click();
    await expect(page.getByText("No shop", { exact: true })).toBeVisible();
    await button("Discard cover").click();
    await expect(button("Digging at " + second)).toBeVisible();

    await pool.query(`with album as (
      insert into albums (musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
      values (gen_random_uuid(),'Test album','Test artist','{}','{}',now()) returning id
    ) insert into scans (user_id,album_id,status,scanned_at,idempotency_key)
      select u.id,album.id,'completed',now(),gen_random_uuid() from "user" u,album where email=$1`, [email]);
    await page.goto("/history");
    await button("Edit shop").click();
    await branch(first).click();
    await expect(page.getByText(first + " · West")).toBeVisible();
    await page.goto("/home");
    await button("Digging at " + second).click();
    await expect(branch(first)).toContainText("Last dig ·");
    await page.keyboard.press("Escape");
    await button("Clear").click();
    await page.reload();
    await expect(button("Choose shop")).toBeVisible();
    await page.goto("/history");
    await button("Edit shop").click();
    await button("Remove shop").click();
    await expect(page.getByText(first + " · West")).toHaveCount(0);
  } finally {
    await pool.end();
  }
});

test("Discover opens a branch, restores Want from an album and starts a shop session", async ({ page, baseURL }, info) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  const id = randomUUID();
  const name = "Records " + info.project.name;
  const group = randomUUID();
  const album = randomUUID();
  try {
    await (await register(email, password))();
    await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country)
      values ($1,$2,$3,'1 Road','North','City','GR')`, [id, id, name]);
    await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
      values ($1,$2,'Night Sky','Blue Moon','{}',$3,now())`, [album, group,
      { source: "musicbrainz", entity: "release-group", url: "https://musicbrainz.org/release-group/" + group }]);
    await pool.query("update shops set verified_at=now(),phone='+302310000000' where id=$1", [id]);
    await pool.query(`insert into shop_links (shop_id,platform,url,verified_at) values
      ($1,'website','https://shop.example.com/',now()), ($1,'instagram','https://instagram.com/demo/',now())`, [id]);
    await pool.query(`insert into scans (user_id,album_id,status,scanned_at,idempotency_key,shop_id)
      select id,$1,'completed',now()-n*interval '1 day',gen_random_uuid(),$2
      from "user", generate_series(0,1) n where email=$3`, [album, id, email]);
    await pool.query(`insert into library_items (user_id,album_id,status)
      select id,$1,'want' from "user" where email=$2`, [album, email]);
    await login(page, email, password, baseURL!, auth);
    const path = "/api/shops/" + id + "/scans";
    expect((await page.request.get(path + "?status=have")).status()).toBe(400);
    expect((await page.request.get(path + "?userId=other")).status()).toBe(400);
    const discover = page.getByRole("link", { name: "Discover", exact: true });
    await discover.click();
    if (process.env.PUBLIC_DISCOVER_ENABLED === "true") await page.getByRole("link", { name: /Browse record shops/ }).click();
    await expect(page.getByRole("heading", { name: "Record shops" })).toBeVisible();
    const banner = page.getByRole("banner");
    const logo = banner.getByRole("link", { name: "deeg", exact: true });
    const profile = banner.getByRole("link", { name: "Profile" });
    await expect(logo).toBeVisible();
    await expect(profile).toBeVisible();
    const row = page.getByRole("listitem").filter({ hasText: name });
    await expect(row).toContainText("2 discoveries · 1 wanted");
    await expect(row).toContainText("Last dig ·");
    await row.getByRole("link").click();
    const scans = page.getByRole("link", { name: /Night Sky/ });
    await expect(scans).toHaveCount(2);
    await expect(page.getByText("1 Road · North, City")).toHaveCSS("color", "rgb(255, 254, 250)");
    await expect(page.getByText(/^Your private discovery history\./)).toBeVisible();
    await expect(page.getByText(/^Last dig · /)).toHaveCSS("color", "rgb(255, 254, 250)");
    const desktop = page.viewportSize()!.width >= 768;
    await expect(logo).toBeVisible({ visible: desktop });
    await expect(profile).toBeVisible({ visible: desktop });
    await expect(discover).toBeInViewport();
    const shopBack = page.getByRole("link", { name: "Back to Record shops" });
    await expect(shopBack).toHaveAttribute("href", directoryPath);
    if (!desktop) {
      const title = (await shopBack.getByText("Record shops").boundingBox())!;
      expect(title.x + title.width / 2).toBeCloseTo(page.viewportSize()!.width / 2, 0);
      await expect(shopBack.locator("svg")).toHaveCSS("width", "24px");
    }
    const links = page.getByRole("group", { name: "Shop links" });
    await expect(links.getByText("Website")).toHaveAttribute("href", "https://shop.example.com/");
    await expect(links.getByText("Instagram")).toHaveAttribute("rel", "noopener noreferrer");
    await expect(links.getByText("Call")).toHaveAttribute("href", "tel:+302310000000");
    await expect(links.getByText("Discogs")).toHaveCount(0);
    await expect(links.getByText("Directions").locator("svg.lucide-map-pin")).toBeVisible();
    await expect(links.getByText("Directions")).toHaveAttribute("href",
      "https://www.google.com/maps/dir/?api=1&destination=1+Road%2C+City%2C+GR");
    await expect(discover).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: "Want", exact: true }).click();
    await expect(scans).toHaveCount(1);
    await scans.click();
    const summary = page.getByRole("button", { name: "Discovered at " + name, exact: true });
    await summary.click();
    await expect(page.getByRole("heading", { name: "Discovered at" })).toBeInViewport();
    if (!desktop) await expect(page.locator("#discovered-at")).toHaveCSS("border-top-width", "0px");
    await expect(page.getByRole("link", { name: name + " · North" })).toHaveCount(1);
    await page.getByText("2 encounters").click();
    const older = page.getByRole("button", { name: "Edit shop", exact: true }).last();
    await older.click();
    await page.getByRole("button", { name: "Remove shop" }).click();
    const add = page.getByRole("button", { name: "Add shop", exact: true });
    await expect(add).toBeVisible();
    await expect(page.getByRole("link", { name: "View dig · 1 scan", exact: true })).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Edit shop", exact: true })).toHaveCount(1);
    const assignments = async () => (await pool.query(
      "select shop_id from scans where album_id=$1 order by scanned_at desc", [album],
    )).rows;
    expect(await assignments()).toEqual([{ shop_id: id }, { shop_id: null }]);
    await add.click();
    await page.getByRole("dialog").getByRole("button", { name: new RegExp(name) }).click();
    await expect(page.getByText("2 encounters")).toBeVisible();
    expect(await assignments()).toEqual([{ shop_id: id }, { shop_id: id }]);
    await page.getByRole("link", { name: "Back to " + name }).click();
    await expect(scans).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Want", exact: true })).toHaveAttribute("aria-pressed", "true");
    const start = page.getByRole("button", { name: "Start digging" });
    await start.click();
    const active = page.getByRole("button", { name: "Digging at " + name });
    await expect(active).toBeVisible();
    await page.getByRole("button", { name: "Clear", exact: true }).click();
    await discover.click();
    if (process.env.PUBLIC_DISCOVER_ENABLED === "true") await page.getByRole("link", { name: /Browse record shops/ }).click();
    await expect(page.getByRole("heading", { name: "Record shops" })).toBeVisible();
    await row.getByRole("button", { name: "Start digging" }).click();
    await expect(active).toBeVisible();
    await page.reload();
    await expect(active).toBeVisible();
    await page.getByRole("link", { name: "Library", exact: true }).click();
    const card = page.getByRole("link", { name: /Night Sky/ });
    await expect(card.getByText(name, { exact: true })).toBeVisible();
    await card.click();
    await expect(summary).toBeVisible();
  } finally {
    await pool.end();
  }
});

test("a gateway timeout recovers recognition for a private save and later verification", async ({ page, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  const id = randomUUID();
  const revision = randomUUID();
  try {
    await (await register(email, password))();
    await page.route("**/api/settings", route => route.fulfill({
      json: { preferredProvider: "openai", billingMode: "hosted" },
    }));
    await login(page, email, password, baseURL!, auth);
    await expect(page.getByText("1 scan left today")).toBeVisible();
    const recovery = { status: 504, target: { id } };
    const endpoint = "/api/scans/recover";
    expect((await page.request.post(endpoint, {
      headers: { origin: "https://example.invalid" }, data: recovery,
    })).status()).toBe(403);
    expect((await page.request.post(endpoint, {
      headers: { origin: baseURL! }, data: { ...recovery, userId: randomUUID() },
    })).status()).toBe(400);

    let uploads = 0;
    await page.route("**/api/scans", async route => {
      uploads++;
      const key = route.request().headers()["idempotency-key"];
      const progress = {
        revision, recognitionProvider: "openai",
        hints: [{ artist: "Example", title: "Test", year: null, confidence: "high" }],
        failure: { status: 503, error: {
          code: "METADATA_UNAVAILABLE", message: "MusicBrainz unavailable", retryable: true,
        } },
      };
      await pool.query(`insert into scans (id,user_id,status,idempotency_key,candidates)
        select $1,id,'failed',$2,$3 from "user" where email=$4`, [id, key, progress, email]);
      await route.fulfill({ status: 504, body: "Gateway timeout" });
    });
    const buffer = await sharp({ create: { width: 48, height: 48, channels: 3, background: "blue" } }).png().toBuffer();
    await page.getByLabel("Gallery image").setInputFiles({ name: "test.png", mimeType: "image/png", buffer });
    const recovered = page.waitForResponse(response => response.url().endsWith(endpoint));
    await page.getByRole("button", { name: "Scan cover" }).click();
    expect((await recovered).status()).toBe(200);
    await expect(page.getByText("Suggestion · Unverified")).toBeVisible();
    await expect(page.getByRole("button", { name: /Retry MusicBrainz|Try again/ })).toHaveCount(0);
    await page.reload();
    const banner = page.getByRole("region", { name: "Unfinished scan" });
    await banner.getByRole("button", { name: "Check scan status" }).click();
    await page.getByRole("button", { name: "Edit details" }).click();
    const title = "Petrichor " + randomUUID();
    await page.getByLabel("Album title").fill(title);
    await page.getByLabel("Artist", { exact: true }).fill("Andreas Polyzogopoulos");
    await page.getByLabel("Year (optional)").fill("2023");
    await page.getByRole("button", { name: "Confirm album" }).click();
    await expect(page.getByText("Unverified", { exact: true })).toBeVisible();
    await page.route("**/api/albums/*/insights", route => route.fulfill({ status: 503 }));
    await page.getByRole("link", { name: "View album" }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Unverified" })).toBeVisible();
    await expect(page.getByText(/These details come from your scan/)).toBeVisible();
    await expect(page.getByText(/Sound descriptions and tags may be uncertain/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Edit details" })).toHaveCount(0);
    await expect(page.getByText(/^Last updated/).locator("time")).toHaveAttribute("datetime", /T\d{2}:\d{2}/);
    await expect(page.getByRole("link", { name: "MusicBrainz" })).toHaveCount(0);
    const group = randomUUID(), shared = randomUUID();
    const url = "https://musicbrainz.org/release-group/" + group;
    await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,first_release_date,metadata,provenance,fetched_at)
      values ($1,$2,$3,'Andreas Polyzogopoulos','2023','{}',$4,now())`,
      [shared, group, title, { source: "musicbrainz", entity: "release-group", url }]);
    await page.reload();
    await expect(page).toHaveURL(baseURL + "/albums/" + shared);
    await expect(page.getByRole("link", { name: "MusicBrainz", exact: true })).toHaveAttribute("href", url);
    await expect(page.getByText("Unverified", { exact: true })).toHaveCount(0);
    expect(uploads).toBe(1);
  } finally {
    await pool.end();
  }
});

test("digs preserve visits, layout, loaded records and origins on mobile and desktop", async ({ page, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  const branch = randomUUID();
  const album = randomUUID();
  const group = randomUUID();
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const link = (name: string) => page.getByRole("link", { name, exact: true });
  try {
    await (await register(email, password))();
    await pool.query(`insert into shops (id,slug,name,address,neighbourhood,city,country)
      values ($1::uuid,$1::uuid::text,'Vinyl Room','1 Road','North','City','GR')`, [branch]);
    await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
      values ($1,$2,'Daylight','Quartet','{}',$3,now())`, [album, group,
      { source: "musicbrainz", entity: "release-group", url: "https://musicbrainz.org/release-group/" + group }]);
    await pool.query(`insert into scans (user_id,album_id,status,scanned_at,idempotency_key,shop_id)
      select id,$1,'completed',now()-n*interval '1 minute',gen_random_uuid(),$2
      from "user", generate_series(0,21) n where email=$3`, [album, branch, email]);
    await pool.query(`insert into library_items (user_id,album_id,status)
      select id,$1,'have' from "user" where email=$2`, [album, email]);
    const artwork = "https://coverartarchive.org/release-group/" + group + "/front-500";
    const image = await sharp({ create: { width: 250, height: 250, channels: 3, background: "blue" } }).png().toBuffer();
    await page.route(artwork, route => route.fulfill({ contentType: "image/png", body: image }));
    await page.route("**/api/digs?view=home", async route => {
      const response = await route.fetch();
      const json = await response.json();
      json.digs[0].items[0].artworkUrl = artwork;
      await route.fulfill({ response, json });
    }, { times: 1 });
    await login(page, email, password, baseURL!, auth);
    const current = page.getByRole("region", { name: "Current dig" });
    const recent = page.getByRole("region", { name: "Recent digs" });
    await expect(current).toContainText("22 scans");
    const currentBadges = current.getByText("Have", { exact: true });
    await expect(currentBadges).toHaveCount(20);
    const column = current.getByRole("link", { name: /Daylight/ }).first();
    await expect(column.locator("img")).toBeVisible();
    const cover = await column.locator("img").boundingBox();
    expect(cover!.width).toBe((await column.boundingBox())!.width);
    expect(cover!.height).toBe(cover!.width);
    const badge = await currentBadges.first().boundingBox();
    expect(badge!.y).toBeGreaterThan(cover!.y + cover!.height);
    expect(badge!.x).toBe(cover!.x);
    await expect(recent).toHaveCount(0);
    await current.getByText("Current dig").click();
    await expect(page.getByText("22 scans · 1 album · 0 Want · 1 Have")).toBeVisible();
    const records = page.getByRole("link", { name: /Daylight/ });
    const badges = records.getByText("Have", { exact: true });
    await expect(badges).toHaveCount(20);
    await button("Have").click();
    await expect(records).toHaveCount(1);
    await expect(badges).toHaveCount(0);
    await button("List").click();
    await expect(records.locator("time")).toBeVisible();
    await expect(badges).toHaveCount(0);
    await button("Grid").click();
    await button("Want").click();
    await expect(page.getByText(/No albums in this dig/)).toBeVisible();
    await button("All").click();
    await button("List").click();
    await button("Load more").click();
    await expect(records).toHaveCount(22);
    await records.last().click();
    await page.getByText("22 encounters").click();
    const visits = link("View dig · 22 scans");
    await expect(visits).toHaveCount(22);
    await visits.first().click();
    await expect(page.getByText("22 scans · 1 album · 0 Want · 1 Have")).toBeVisible();
    await link("Back to Album").click();
    await link("Back to Dig").click();
    await expect(button("List")).toHaveAttribute("aria-pressed", "true");
    await expect(records).toHaveCount(22);
    await expect(records.last()).toBeInViewport();
    await link("Back to Home").click();
    await expect(current).toBeVisible();
    await pool.query(`insert into scans (user_id,album_id,status,scanned_at,idempotency_key)
      select id,$1,'completed',now(),gen_random_uuid() from "user" where email=$2`, [album, email]);
    await page.reload();
    await expect(current).toContainText("1 scan");
    await recent.getByText("Vinyl Room").click();
    await page.getByText("More digs at Vinyl Room").click();
    await expect(page.getByText("Your discoveries here")).toBeInViewport();
    await page.getByText("22 scans", { exact: true }).click();
    await link("Back to Vinyl Room").click();
    await expect(page.getByText("Your discoveries here")).toBeVisible();
    await page.goto("/home");
    await recent.getByText("All").click();
    await expect(button("Digs")).toHaveAttribute("aria-pressed", "true");
    const single = page.getByRole("link").filter({ hasText: /Current dig.*1 scan/ }).locator("strong");
    await expect(single).toContainText("Current dig · ");
    await expect(single).not.toContainText(" – ");
    const start = (await single.innerText()).replace("Current dig · ", "");
    await expect(page.getByRole("link", { name: /Vinyl Room.*22 scans/ })).toContainText(" – ");
    await single.click();
    await expect(page.getByText("1 scan · 1 album · 0 Want")).toBeVisible();
    await expect(page.getByText(start, { exact: true })).toBeVisible();
    await expect(page.getByText(/More digs at/)).toHaveCount(0);
    await link("Back to History").click();
    await button("All").click();
    await page.getByLabel("Artist or album").fill("Daylight");
    await button("Search").click();
    await button("Digs").click();
    await button("All").click();
    await expect(page.getByLabel("Artist or album")).toHaveValue("Daylight");

    await test.step("a single badge overlays the cover without shifting grid titles", async () => {
      const second = randomUUID();
      await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
        values ($1,$2,'Woven','Yako Trio','{}','{}',now())`, [second, randomUUID()]);
      await pool.query(`update scans set album_id=$1 where id=(
        select id from scans where shop_id=$2 order by scanned_at desc offset 1 limit 1
      )`, [second, branch]);
      await page.goto("/home");
      await recent.getByText("Vinyl Room").click();
      const badge = records.first().getByText("Have", { exact: true });
      await expect(badge).toHaveCSS("font-size", "11px");
      const other = page.getByRole("link", { name: /Woven/ });
      await expect(other).toBeVisible();
      await expect(other.getByText("Have", { exact: true })).toHaveCount(0);
      const box = (await badge.boundingBox())!;
      const title = (await records.first().locator("strong").boundingBox())!;
      expect(box.y + box.height).toBeLessThan(title.y);
      expect(title.y).toBe((await other.locator("strong").boundingBox())!.y);
      await button("List").click();
      await expect(badge).toHaveCSS("position", "static");
      await expect(badge).toHaveCSS("font-size", "12px");

      await pool.query(`insert into library_items (user_id,album_id,status)
        select id,$1,'want' from "user" where email=$2`, [second, email]);
      await page.reload();
      const wantBadge = other.getByText("Want", { exact: true });
      await expect(wantBadge).toBeVisible();
      await button("Want").click();
      await expect(records).toHaveCount(0);
      await expect(other).toBeVisible();
      await expect(wantBadge).toHaveCount(0);
      await button("Grid").click();
      await expect(other.locator("time")).toHaveCount(0);
      await expect(wantBadge).toHaveCount(0);
    });
  } finally {
    await pool.end();
  }
});

test("Home refreshes at the server deadline and keeps scanning available after a failed read", async ({ page, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  try {
    await (await register(email, password))();
    const now = new Date();
    const id = randomUUID();
    let reads = 0;
    await page.route("**/api/digs?view=home", route => {
      reads++;
      if (reads > 2) return route.fulfill({ status: 503 });
      return route.fulfill({ json: {
        now: now.toISOString(), nextCursor: null, digs: [{
          id, start: now.toISOString(), end: now.toISOString(), scans: 1, searches: 1, albums: 1, matches: 1, wanted: 0, have: 0,
          expiresAt: reads === 1 ? new Date(now.getTime() + 1500).toISOString() : null, shop: null,
          items: [{ id, albumId: id, manualSearch: true, title: "Test", artist: "Example", timestamp: now.toISOString(),
            firstReleaseDate: null, artworkUrl: null }],
        }],
      } });
    });
    await login(page, email, password, baseURL!, auth);
    await expect(page.getByText("Current dig")).toBeVisible();
    await expect(page.getByText("Recent digs")).toBeVisible();
    await expect(page.getByRole("region", { name: "Recent digs" })).toContainText("1 manual search");
    await expect(page.getByText(/Verified by search/)).toBeVisible();
    await expect(page.getByText("Current dig")).toHaveCount(0);
    await page.reload();
    await expect(page.getByText("Couldn’t load digs. Retry")).toBeVisible();
    await expect(page.getByRole("button", { name: "Take photo" })).toBeEnabled();
  } finally {
    await pool.end();
  }
});
