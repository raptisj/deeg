import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { testAuth } from "../test-auth";

const enabled = process.env.PUBLIC_DISCOVER_ENABLED === "true" && process.env.PUBLIC_ALBUMS_ENABLED === "true";

test("public album routes stay closed until both switches are enabled", async ({ request }) => {
  test.skip(enabled);
  expect((await request.get("/discover/albums")).status()).toBe(404);
  expect((await request.get("/discover/albums/" + randomUUID())).status()).toBe(404);
});

test("one public album URL serves guests and members without enrichment or automatic saves", async ({ page, baseURL, request }) => {
  test.skip(!enabled);
  test.setTimeout(90000);
  const { pool, register, auth } = testAuth();
  const group = randomUUID(), id = randomUUID(), release = randomUUID();
  const title = "Blue " + group.slice(0, 8);
  const path = "/discover/albums/trio-" + title.toLowerCase().replace(" ", "-") + "-" + group;
  const email = randomUUID() + "@example.com", password = randomUUID();
  try {
    await (await register(email, password))();
    await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,first_release_date,metadata,provenance,fetched_at)
      values ($1,$2,$3,'Trio','1981-05','{"internal":"raw-marker"}',$4,now())`, [id, group, title,
      { source: "musicbrainz", entity: "release-group", url: "https://musicbrainz.org/release-group/" + group }]);
    await pool.query(`insert into album_genres (album_id,genre_id,support,fetched_at)
      select $1,vocabulary_key::uuid,4,now() from tags where category='genres'
        and vocabulary_label='jazz' and active and provenance='musicbrainz'`, [id]);
    const cover = "https://coverartarchive.org/release-group/" + group + "/front-500";
    const artEnabled = process.env.COVER_ART_ENABLED === "true";
    await pool.query(`update albums set artwork_url=$2, artwork_source='cover-art-archive',
      artwork_status='available', artwork_checked_at=now()-interval '7 days' where id=$1`, [id, cover]);
    const images: string[] = [];
    let fail = false;
    // The unfiltered catalogue also includes covers from other test fixtures.
    const archive = /^https:\/\/coverartarchive\.org\/release-group\/[a-f0-9-]{36}\/front-500$/;
    await page.route(archive, route => {
      images.push(route.request().method());
      if (fail) return route.abort();
      return route.fulfill({ contentType: "image/svg+xml",
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50"/></svg>' });
    });
    await pool.query(`insert into album_metadata_snapshots
      (album_id,group_id,release_id,generation,version,status,projection,attempted_at,fetched_at,retry_at)
      values ($1,$2,$3,gen_random_uuid(),1,'complete',$4,now(),now(),now()-interval '1 day')`, [id, group, release,
      { releaseId: release, title, date: "1981", artists: [randomUUID()], compilation: false, credits: [],
        tracks: [{ title: "First track", disc: 1, position: 1, recordingId: randomUUID(),
          credits: [{ name: "Player", artistId: randomUUID(), role: "performer", roleId: randomUUID(),
            instrument: "piano", instrumentId: randomUUID() }], works: [] }] }]);
    const unexpected: string[] = [];
    page.on("request", req => {
      const url = new URL(req.url());
      if (artEnabled && req.resourceType() === "image" && archive.test(req.url()) &&
        (req.url() === cover || new URL(page.url()).pathname === "/discover/albums")) return;
      if (url.origin !== baseURL || /^\/api\/(albums|library|scans|shops)/.test(url.pathname)) unexpected.push(url.pathname);
    });
    // Local browser projects share the same ten-request Discover bucket.
    if (!process.env.DISCOVER_CLIENT_IP_HEADER) await new Promise(resolve => setTimeout(resolve, 10000));
    await page.goto("/discover");
    await page.getByRole("link", { name: "Browse albums" }).click();
    await page.getByRole("searchbox").fill(title);
    await page.getByRole("button", { name: "Search", exact: true }).click();
    const link = page.getByRole("link", { name: new RegExp(title) });
    if (artEnabled) await expect(link.locator("img")).toHaveAttribute("src", cover);
    await link.click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByText("Trio · 1981")).toBeVisible();
    const image = page.getByRole("img", { name: title + " album cover" });
    if (artEnabled) {
      await expect(image).toHaveAttribute("src", cover);
      await expect(image).toHaveAttribute("referrerpolicy", "no-referrer");
    } else await expect(image).toHaveCount(0);
    await expect(page.getByText(/Showing previously saved credits/)).toBeVisible();
    const overview = page.getByRole("region", { name: "About this album" });
    await expect(overview).toContainText("was first released in 1981");
    await expect(overview).toContainText("First track");
    await expect(overview.getByText("jazz", { exact: true })).toBeVisible();
    await expect(overview.getByText("piano", { exact: true })).toBeVisible();
    await expect(overview.getByRole("link", { name: "CC BY-NC-SA 3.0" })).toBeVisible();
    for (const name of ["Spotify", "YouTube", "Bandcamp"]) {
      const link = page.getByRole("link", { name: "Search " + name });
      await expect(link.locator("svg").first()).toBeVisible();
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
    }
    await page.getByText("Tracklist and credits (1)").click();
    await expect(page.locator("ol").getByText(/First track/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("link", { name: "Sign in to deeg" }).click();
    await page.route("**/api/auth/sign-in/email", async route => {
      const result = await auth.api.signInEmail({ body: route.request().postDataJSON(),
        headers: new Headers({ origin: baseURL! }), asResponse: true });
      await route.fulfill({ status: result.status, headers: Object.fromEntries(result.headers), body: await result.text() });
    });
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(path, { timeout: 15000 });
    await expect(page.getByRole("link", { name: "Search in deeg" })).toBeVisible();
    expect((await pool.query("select id from library_items where album_id=$1", [id])).rowCount).toBe(0);
    await pool.query('insert into library_items (user_id,album_id) select id,$1 from "user" where email=$2', [id, email]);
    fail = true;
    await page.reload();
    await expect(page.locator("article .vinyl")).toBeVisible();
    expect(images.length > 0).toBe(artEnabled);
    expect(images.every(method => method === "GET")).toBe(true);
    await expect(page.getByRole("link", { name: "Open in deeg" })).toHaveAttribute("href", "/albums/" + id);
    // Extra HTTP assertions share the visitor's rate limit. Respect Retry-After.
    async function getPublicPage(url: string) {
      let result = await request.get(url);
      if (result.status() === 429) {
        await new Promise(resolve => setTimeout(resolve, 2000 * Number(result.headers()["retry-after"])));
        result = await request.get(url);
      }
      return result;
    }
    const response = await getPublicPage("/discover/albums/old-name-" + group);
    expect(response.url()).toBe(baseURL + path);
    const html = await response.text();
    expect(html).toContain('rel="canonical" href="' + baseURL + path + '"');
    expect(html).toContain('property="og:url" content="' + baseURL + path + '"');
    expect(html).not.toContain(id);
    expect(html).not.toMatch(/raw-marker|Your discoveries|Related discoveries/);
    expect((await getPublicPage("/discover/albums/" + randomUUID())).status()).toBe(404);
    expect(unexpected).toEqual([]);
    expect((await pool.query("select id from scans where album_id=$1", [id])).rowCount).toBe(0);
    expect((await pool.query("select 1 from album_insights where album_id=$1", [id])).rowCount).toBe(0);
  } finally {
    await pool.end();
  }
});
