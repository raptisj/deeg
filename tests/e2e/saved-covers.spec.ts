import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import { testAuth } from "../test-auth";
import { login } from "./login";

test.beforeEach(async ({ page, baseURL }) => {
  const { pool, auth, register } = testAuth();
  const email = randomUUID() + "@example.com";
  const password = randomUUID();
  try {
    await (await register(email, password))();
    await login(page, email, password, baseURL!, auth);
  } finally {
    await pool.end();
  }
});

test("saved covers stay local across reconnect and reload, separate from immediate scans", async ({ page, context }) => {
  const headers = { origin: new URL(page.url()).origin };
  const data = { preferredProvider: "openai", billingMode: "hosted" };
  expect((await page.request.patch("/api/settings", { data, headers })).ok()).toBe(true);
  expect((await page.request.get("/api/settings", { headers: { "X-Expected-Account": "different" } })).status()).toBe(401);
  expect((await page.request.post("/api/scans", {
    headers: { ...headers, "X-Expected-Account": "different" },
  })).status()).toBe(401);
  const file = { name: "cover.png", mimeType: "image/png", buffer: await sharp({
    create: { width: 48, height: 48, channels: 3, background: "blue" },
  }).png().toBuffer() };
  const keys: string[] = [];
  let limit = 1;
  await page.route("**/api/usage", route => route.fulfill({ json: {
    limit, used: 0, hostedAvailable: true, resetAt: new Date(Date.now() + 86400000).toISOString(),
  } }));
  const attempt = {
    id: randomUUID(), revision: randomUUID(), candidates: [], retry: null, error: null,
    albumId: null, verified: null, status: "needs_confirmation",
  };
  const unmatched = { ...attempt, retry: "image",
    suggestion: { artist: "Example", title: "Record" } };
  let retries = 0;
  await page.route("**/api/scans/*/retry", route => {
    const req = route.request();
    expect(req.headers()["idempotency-key"]).toBe(attempt.revision);
    expect(req.headers()["x-saved-cover"]).toBe("1");
    expect(req.postDataBuffer()?.includes('name="image"')).toBe(true);
    retries++;
    return route.fulfill({ status: 502, json: {
      ...attempt, retry: "image", status: "failed", revision: randomUUID(),
      error: { code: "AI_INVALID_RESPONSE", message: "Couldn’t read this cover.", retryable: true },
    } });
  });
  await page.route("**/api/scans", async route => {
    const req = route.request();
    keys.push(req.headers()["idempotency-key"]);
    expect(req.headers()["x-scan-provider"]).toBe("openai");
    expect(req.headers()["x-expected-billing-mode"]).toBe("hosted");
    expect(req.postDataBuffer()?.includes('name="capturedAt"')).toBe(true);
    if (keys.length === 2) return route.abort("connectionreset");
    return route.fulfill({ json: keys.length === 4
      ? { ...attempt, id: randomUUID(), status: "completed", albumId: randomUUID() } : keys.length === 3 ? unmatched : attempt });
  });
  await page.goto("/home");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const add = async () => {
    await page.getByLabel("Gallery image").setInputFiles(file);
    await button("Save for later").click();
    await expect(button("Take photo")).toBeEnabled();
  };
  await expect(page.getByText("1 scan left today")).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText(/You’re offline. Take photos/)).toBeVisible();
  await add();
  await add();
  await add();
  await button("Review").click();
  await expect(page.getByAltText("Cover thumbnail")).toHaveCount(3);
  await button("Remove").first().click();
  await expect(page.getByText("2 saved covers")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/You’re back online/)).toBeVisible();
  await expect(button("Scan all 2 covers")).toBeDisabled();
  await page.getByRole("checkbox").first().uncheck();
  await expect(button("Scan selected (1)")).toBeEnabled();
  await page.getByLabel("Camera image").setInputFiles(file);
  await expect(page.getByAltText("Selected cover")).toBeVisible();
  limit = 5;
  await page.reload();
  await expect(page.getByText("2 saved covers")).toBeVisible();
  await expect(page.getByRole("region", { name: "Unfinished scan" })).toBeVisible();
  expect(keys).toEqual([]);
  await button("Scan cover").click();
  await button("Discard cover").click();
  expect(keys).toHaveLength(1);
  await button("Review").click();
  await button("Scan all 2 covers").click();
  await expect(button("Resume")).toBeEnabled();
  expect(keys).toHaveLength(2);
  await button("Resume").click();
  await expect(page.getByText(/1 identified · 1 needs attention/)).toBeVisible();
  expect(keys).toHaveLength(4);
  expect(keys[1]).toBe(keys[2]);
  expect(new Set(keys).size).toBe(3);
  await page.reload();
  const review = page.getByRole("region", { name: "Saved covers" });
  const summary = review.getByText("0 identified · 1 needs attention · 0 remaining");
  await expect(button("Review")).toBeVisible();
  await expect(summary).toBeHidden();
  await button("Review").click();
  await expect(summary).toBeVisible();
  await button("Close review").click();
  await expect(summary).toBeHidden();
  await button("Review").click();
  await expect(summary).toBeVisible();
  await expect(review).not.toContainText(/openai|gemini|hosted|scans available|scans may incur charges|saving uses no allowance/i);
  await expect(review).toContainText("Record · Example");
  await expect(review.getByAltText("Cover thumbnail")).toBeVisible();
  const field = review.getByLabel("Search by artist or album");
  await expect(review.getByText("We couldn’t identify this record")).toBeVisible();
  await expect(review.getByText(/Try a clearer photo/)).toBeVisible();
  await expect(field).toBeHidden();
  await expect(button("Remove cover")).toBeVisible();
  await expect(review.getByRole("button", { name: /Retry original photo/ })).toHaveCount(0);
  const otherSide = review.getByLabel("Another side of this record");
  const chooser = page.waitForEvent("filechooser");
  await button("Scan another side").click();
  await (await chooser).setFiles(file);
  await expect(review.getByAltText("New photo preview")).toBeVisible();
  await expect(review.getByText(/may incur charges/)).toBeVisible();
  await button("Cancel").click();
  await expect(review.getByAltText("New photo preview")).toHaveCount(0);
  expect(retries).toBe(0);
  await button("Search manually").click();
  const search = button("Search");
  await expect(field).toHaveValue("Record");
  await expect(field).toHaveCSS("border-top-width", "1px");
  let searches = 0;
  await page.route("**/api/albums/search?*", route => {
    expect(new URL(route.request().url()).searchParams.get("q")).toBe("Record");
    expect(route.request().headers()["x-cover-search"]).toBe("title");
    searches++;
    if (searches === 1) return route.fulfill({ status: 504, contentType: "text/html", body: "Gateway" });
    if (searches === 2) return route.fulfill({ status: 504, json: {
      error: { code: "TIMEOUT", message: "Metadata request timed out.", retryable: true },
    } });
    return route.fulfill({ json: { candidates: [
      { title: "Another Record", artist: "Other", firstReleaseDate: null, musicbrainzId: randomUUID() },
    ] } });
  });
  await search.click();
  await expect(field).toHaveValue("Record");
  await expect(review.getByRole("alert")).toContainText("The request timed out.");
  await search.click();
  await expect(review.getByRole("alert")).toContainText("Metadata request timed out.");
  await field.press("Enter");
  await expect(review).toContainText("No exact title match.");
  await expect(search).toBeDisabled();
  await field.fill("Other");
  await expect(search).toBeEnabled();
  await expect(review.getByText("Another Record")).toBeHidden();
  await review.getByRole("button", { name: /Show less likely matches/ }).click();
  await expect(review.getByText("Another Record")).toBeVisible();
  await expect(summary).toBeVisible();
  expect(searches).toBe(3);
  expect(retries).toBe(0);
  await otherSide.setInputFiles(file);
  await button("Scan this photo").click();
  await expect(review.getByRole("button", { name: /Retry original photo/ })).toBeEnabled();
  await expect.poll(() => retries).toBe(1);
  await expect(review.getByText("From an earlier scan")).toBeVisible();
  expect(keys).toHaveLength(4);
  // Legacy entries may have a preview but no uploadable photo after a failed retry.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("deeg-scanner");
    open.onsuccess = () => {
      const tx = open.result.transaction("saved", "readwrite");
      const store = tx.objectStore("saved");
      const read = store.getAll();
      read.onsuccess = () => {
        const [item] = read.result;
        store.put({ ...item, interrupted: true, thumbnail: item.blob, blob: undefined });
      };
      tx.oncomplete = () => { open.result.close(); resolve(); };
      tx.onabort = () => reject(tx.error);
    };
  }));
  let checks = 0;
  await page.route("**/api/scans/" + attempt.id, route => {
    expect(route.request().method()).toBe("GET");
    expect(route.request().postDataBuffer()).toBeNull();
    checks++;
    return route.fulfill({ json: unmatched });
  });
  await page.reload();
  await button("Review").click();
  await expect(button("Scan another side")).toBeVisible();
  await button("Search manually").click();
  await expect(review.getByAltText("Cover thumbnail")).toBeVisible();
  await expect(review.getByRole("button", { name: /Retry original photo|Check scan status|Scan all|Clear selection/ })).toHaveCount(0);
  await expect(field).toBeEnabled();
  expect(checks).toBe(1);
  expect(retries).toBe(1);
  expect(keys).toHaveLength(4);
  const other = await context.newPage();
  await other.goto("/home");
  await expect(other.getByText("1 saved cover")).toBeVisible();
  await page.getByRole("link", { name: "Profile" }).click();
  page.once("dialog", dialog => dialog.accept());
  await button("Sign out").click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(other).toHaveURL(/\/sign-in$/);
  expect(await page.evaluate(() => new Promise<number>(resolve => {
    const open = indexedDB.open("deeg-scanner");
    open.onsuccess = () => {
      const count = open.result.transaction("saved").objectStore("saved").count();
      count.onsuccess = () => resolve(count.result);
      open.result.close();
    };
  }))).toBe(0);
});

test("upgrading preserves the pending slot and a full queue refuses new covers without eviction", async ({ page }) => {
  await page.goto("/profile");
  const expires = await page.evaluate(async () => {
    const { user } = await (await fetch("/api/auth/get-session")).json();
    const expires = Date.now() + 60 * 60 * 1000;
    await new Promise<void>((resolve, reject) => {
      const drop = indexedDB.deleteDatabase("deeg-scanner");
      drop.onerror = () => reject(drop.error);
      drop.onsuccess = () => {
        const open = indexedDB.open("deeg-scanner", 1);
        open.onupgradeneeded = () => open.result.createObjectStore("covers");
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("covers", "readwrite");
          tx.objectStore("covers").put({
            owner: user.id, key: crypto.randomUUID(), expires,
            blob: new Blob(["test"], { type: "image/jpeg" }),
          }, "pending");
          tx.oncomplete = () => resolve();
          db.close();
        };
      };
    });
    return expires;
  });
  await page.goto("/home");
  const save = page.getByRole("button", { name: "Save for later" });
  await save.click();
  await expect(page.getByText("1 saved cover")).toBeVisible();
  expect(await page.evaluate(() => new Promise<number>(resolve => {
    const open = indexedDB.open("deeg-scanner");
    open.onsuccess = () => {
      const tx = open.result.transaction("saved", "readwrite");
      const store = tx.objectStore("saved");
      const read = store.getAll();
      read.onsuccess = () => {
        const item = read.result[0];
        for (let i = 1; i < 20; i++) store.add({ ...item, key: crypto.randomUUID() });
        store.add({ ...item, owner: "another-account" });
        tx.oncomplete = () => resolve(item.expires);
      };
      open.result.close();
    };
  }))).toBe(expires);
  await page.reload();
  await expect(page.getByText("20 saved covers")).toBeVisible();
  await page.getByLabel("Gallery image").setInputFiles({
    name: "image.png", mimeType: "image/png", buffer: await sharp({
      create: { width: 48, height: 48, channels: 3, background: "blue" },
    }).png().toBuffer(),
  });
  await save.click();
  await expect(page.getByText(/Saved covers are full/)).toBeVisible();
  await expect(page.getByAltText("Selected cover")).toBeVisible();
  await page.clock.setFixedTime(new Date(expires + 1));
  await page.reload();
  await expect(page.getByRole("region", { name: "Unfinished scan" })).toBeVisible();
  await expect(page.getByText("20 saved covers")).toHaveCount(0);
});

test("pause settles the active request, excludes new covers and allows only one tab to resume", async ({ page, context }) => {
  await page.request.patch("/api/settings", {
    headers: { origin: new URL(page.url()).origin },
    data: { preferredProvider: "openai", billingMode: "hosted" },
  });
  await context.route("**/api/usage", route => route.fulfill({ json: {
    limit: 5, used: 0, hostedAvailable: true, resetAt: new Date(Date.now() + 86400000).toISOString(),
  } }));
  const file = { name: "cover.png", mimeType: "image/png", buffer: await sharp({
    create: { width: 48, height: 48, channels: 3, background: "blue" },
  }).png().toBuffer() };
  const keys: string[] = [];
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  await context.route("**/api/scans", async route => {
    keys.push(route.request().headers()["idempotency-key"]);
    await (keys.length === 1 ? first : second).promise;
    return route.fulfill({ json: {
      id: randomUUID(), revision: randomUUID(), candidates: [], retry: null, error: null,
      albumId: randomUUID(), verified: null, status: "completed",
    } });
  });
  await page.reload();
  const add = async () => {
    await page.getByLabel("Gallery image").setInputFiles(file);
    await page.getByRole("button", { name: "Save for later" }).click();
    await expect(page.getByRole("button", { name: "Take photo" })).toBeEnabled();
  };
  await add();
  await add();
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Scan all 2 covers" }).click();
  await expect.poll(() => keys.length).toBe(1);
  const progress = page.getByText("Scanning cover 1 of 2…");
  await expect(progress).toBeVisible();
  await expect(page.locator('article[aria-busy="true"]')).toHaveCount(1);
  await page.getByRole("button", { name: "Pause" }).click();
  first.resolve();
  const resume = page.getByRole("button", { name: "Resume" });
  await expect(resume).toBeEnabled();
  await expect(progress).toBeHidden();
  await add();
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(1);
  await resume.click();
  await expect.poll(() => keys.length).toBe(2);
  const other = await context.newPage();
  await other.goto("/home");
  await other.getByRole("button", { name: "Review" }).click();
  await other.getByRole("button", { name: "Resume interrupted scan" }).click();
  await expect(other.getByText(/being scanned in another tab/)).toBeVisible();
  await other.getByRole("article").filter({ hasText: "Resume interrupted scan" })
    .getByRole("button", { name: "Remove" }).click();
  await expect(other.getByText("2 saved covers")).toBeVisible();
  second.resolve();
  await expect(other.getByText("1 saved cover")).toBeVisible();
  expect(keys).toHaveLength(2);
  expect(new Set(keys).size).toBe(2);
});

test("saved scans recheck billing before upload and reuse server metadata after reload", async ({ page }) => {
  let billingMode = "byok";
  await page.route("**/api/settings", route => route.fulfill({ json: { preferredProvider: "openai", billingMode } }));
  await page.route("**/api/providers", route => route.fulfill({ json: [
    { provider: "openai", byok: true, hosted: true, hasCredential: true },
  ] }));
  let uploads = 0;
  let retries = 0;
  const id = randomUUID();
  const revision = randomUUID();
  const attempt = { id, revision, candidates: [], albumId: null, verified: null };
  const album = { musicbrainzId: randomUUID(), title: "Madar", artist: "Jan Garbarek", firstReleaseDate: "1994" };
  await page.route("**/api/scans", route => {
    uploads++;
    expect(route.request().headers()["x-expected-billing-mode"]).toBe("byok");
    return route.fulfill({ status: 504, json: {
      ...attempt, retry: "metadata", status: "failed",
      error: { code: "METADATA_TIMEOUT", message: "Lookup timed out.", retryable: true },
    } });
  });
  const imageRevision = randomUUID();
  await page.route("**/api/scans/" + id + "/retry", route => {
    retries++;
    if (retries === 1) {
      expect(route.request().headers()["idempotency-key"]).toBe(revision);
      expect(route.request().postDataBuffer()).toBeNull();
      return route.fulfill({ json: {
        ...attempt, retry: "image", error: null, status: "needs_confirmation", revision: imageRevision,
        suggestion: { artist: "Example", title: "Record" }, alternatives: [album],
      } });
    }
    expect(route.request().headers()["idempotency-key"]).toBe(imageRevision);
    expect(route.request().postDataBuffer()?.includes('name="image"')).toBe(true);
    return route.fulfill({ json: {
      ...attempt, retry: null, error: null, status: "needs_confirmation",
      suggestion: { artist: "Jan Garbarek with guests", title: "Madar" }, candidates: [album],
    } });
  });
  const search = Promise.withResolvers<void>();
  const confirm = Promise.withResolvers<void>();
  await page.route("**/api/albums/search?*", async route => {
    if (new URL(route.request().url()).searchParams.get("q") === "Another search") {
      return route.fulfill({ status: 504, body: "Timeout" });
    }
    await search.promise;
    return route.fulfill({ json: { candidates: [album, { ...album, musicbrainzId: randomUUID(), artist: "Other" }] } });
  });
  await page.route("**/api/scans/" + id + "/confirm", async route => {
    expect(route.request().postDataJSON()).toEqual({ query: "Madar", musicbrainzId: album.musicbrainzId });
    await confirm.promise;
    return route.fulfill({ json: {
      ...attempt, retry: null, error: null, status: "completed", verified: album, albumId: randomUUID(),
    } });
  });
  await page.reload();
  await page.getByLabel("Gallery image").setInputFiles({
    name: "test.png", mimeType: "image/png", buffer: await sharp({
      create: { width: 48, height: 48, channels: 3, background: "blue" },
    }).png().toBuffer(),
  });
  await page.getByRole("button", { name: "Save for later" }).click();
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByRole("button", { name: "Scan all 1 cover" })).toBeEnabled();
  await expect(page.getByRole("region", { name: "Saved covers" })).not.toContainText(/Using your API key|Saving uses no allowance/);
  billingMode = "hosted";
  await page.getByRole("button", { name: "Scan all 1 cover" }).click();
  await expect(page.getByText(/Check Settings before resuming/)).toBeVisible();
  expect(uploads).toBe(0);
  billingMode = "byok";
  await page.reload();
  await page.getByRole("button", { name: "Review" }).click();
  await page.getByRole("button", { name: "Scan all 1 cover" }).click();
  await expect(page.getByText(/Couldn’t look up the album/)).toBeVisible();
  await page.reload();
  await page.getByRole("button", { name: "Review" }).click();
  await expect(page.getByAltText("Cover thumbnail")).toBeVisible();
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  const review = page.getByRole("region", { name: "Saved covers" });
  await expect(review.getByText("We couldn’t identify this record")).toBeVisible();
  await expect(review.getByRole("button", { name: /Show less likely matches/ })).toBeVisible();
  await expect(review.getByText("Madar", { exact: true })).toBeHidden();
  expect(retries).toBe(1);
  await review.getByLabel("Another side of this record").setInputFiles({
    name: "back.png", mimeType: "image/png", buffer: await sharp({
      create: { width: 96, height: 48, channels: 3, background: "red" },
    }).png().toBuffer(),
  });
  await expect(review.getByAltText("New photo preview")).toBeVisible();
  expect(retries).toBe(1);
  await review.getByRole("button", { name: "Scan this photo" }).click();
  await expect(review.getByText("Is this your record?")).toBeVisible();
  await expect(review.getByRole("button", { name: /Confirm album/ })).toBeVisible();
  await expect(review.getByAltText("Cover thumbnail")).toBeVisible();
  await expect(review).not.toContainText("Jan Garbarek with guests");
  await expect(review.getByText("Madar", { exact: true })).toHaveCount(1);
  const field = review.getByLabel("Search by artist or album");
  await expect(field).toBeHidden();
  await review.getByText("Search for another album").click();
  await expect(field).toHaveValue("Madar");
  const searchButton = page.getByRole("button", { name: "Search", exact: true });
  await searchButton.click();
  await expect(searchButton).toHaveAttribute("aria-busy", "true");
  search.resolve();
  const match = page.getByRole("button", { name: /Madar.*Jan Garbarek/ });
  const other = page.getByRole("button", { name: /Madar.*Other/ });
  await expect(match).toHaveCSS("border-top-width", "1px");
  await expect(page.getByText("Which album is it?")).toBeVisible();
  await expect(page.getByLabel("Search by artist or album")).toBeHidden();
  await page.getByText("None of these? Search manually.").click();
  await page.getByLabel("Search by artist or album").fill("Another search");
  await searchButton.click();
  await expect(page.getByText("Showing earlier matches.")).toBeVisible();
  const background = await match.evaluate(el => getComputedStyle(el).backgroundColor);
  await match.click();
  await expect(match).toContainText("Saving…");
  await expect(match).toHaveCSS("background-color", background);
  await expect(other).toHaveAttribute("aria-busy", "false");
  await expect(other).toBeDisabled();
  await expect(page.getByText("Saving album…")).toHaveCount(0);
  confirm.resolve();
  await expect(page.locator('[data-slot="toast"]')).toHaveText("Album saved to History.");
  await expect(page.getByText("Saving album…")).toBeHidden();
  await expect(page.getByText(/1 identified/)).toBeVisible();
  expect(uploads).toBe(1);
  await expect.poll(() => retries).toBe(2);
});

async function immediateFixture(page: Page) {
  const file = { name: "record.png", mimeType: "image/png", buffer: await sharp({
    create: { width: 48, height: 48, channels: 3, background: "green" },
  }).png().toBuffer() };
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const settings = { preferredProvider: "gemini", billingMode: "hosted" };
  await page.context().route("**/api/settings", route => route.fulfill({ json: settings }));
  await page.context().route("**/api/usage", route => route.fulfill({ json: {
    limit: 10, used: 0, hostedAvailable: true, resetAt: new Date(Date.now() + 86400000).toISOString(),
  } }));
  const uploads: string[] = [];
  const candidate = { musicbrainzId: randomUUID(), artist: "Example", title: "Record", firstReleaseDate: "1980" };
  const attempt = { id: randomUUID(), revision: randomUUID(), candidates: [candidate],
    albumId: null, verified: null, retry: null, error: null, status: "needs_confirmation" };
  await page.route("**/api/scans", route => {
    const headers = route.request().headers();
    expect(headers["x-saved-cover"]).toBeUndefined();
    expect(headers["x-scan-provider"]).toBe("gemini");
    expect(headers["x-expected-billing-mode"]).toBe("hosted");
    uploads.push(headers["idempotency-key"]);
    return route.fulfill({ json: attempt });
  });
  const choose = async () => {
    await page.getByLabel("Gallery image").setInputFiles(file);
    await expect(button("Scan cover")).toBeEnabled();
  };
  return { file, button, choose, uploads, attempt, candidate };
}

test("immediate confirmation survives repeated MusicBrainz timeouts and reload without uploading again", async ({ page }) => {
  const { button, choose, attempt, candidate, uploads } = await immediateFixture(page);
  const failure = {
    ...attempt, retryCandidateId: candidate.musicbrainzId, status: "failed", retry: "metadata", revision: randomUUID(),
    error: { code: "METADATA_TIMEOUT", message: "Timed out", retryable: true },
  };
  const nextRevision = randomUUID();
  const retries: string[] = [];
  const retryResponse = Promise.withResolvers<void>();
  await page.route("**/api/albums/*/artwork", route => route.fulfill({ json: { artworkUrl: null } }));
  await page.route("**/api/scans/" + attempt.id + "/confirm", route => route.fulfill({ json: failure }));
  await page.route("**/api/scans/" + attempt.id + "/retry", async route => {
    expect(route.request().postDataBuffer()).toBeNull();
    retries.push(route.request().headers()["idempotency-key"]);
    await retryResponse.promise;
    return route.fulfill({ json: retries.length === 1
      ? { ...failure, revision: nextRevision }
      : { ...attempt, status: "completed", albumId: randomUUID(), verified: candidate } });
  });
  await page.reload();
  await choose();
  await button("Scan cover").click();
  const card = page.getByRole("button", { name: /Record.*Example/ });
  await card.click();
  const error = page.getByText("Couldn’t verify this album. Your match is saved.");
  await expect(error).toBeVisible();
  await expect(card).toContainText("Tap to retry");
  await expect(page.getByRole("button", { name: /^(Retry MusicBrainz|Try again)$/ })).toHaveCount(0);
  const bounds = await card.boundingBox();
  await card.click();
  await expect(card).toContainText("Saving…");
  await expect(card).toHaveAttribute("aria-busy", "true");
  await expect(error).toBeHidden();
  await expect(page.getByText(/Checking (MusicBrainz|album)…/)).toHaveCount(0);
  expect(await card.boundingBox()).toEqual(bounds);
  retryResponse.resolve();
  await expect(error).toBeVisible();
  await page.reload();
  const banner = page.getByRole("region", { name: "Unfinished scan" });
  await expect(banner).toBeVisible();
  await expect(banner.getByRole("img")).toHaveCount(0);
  expect(retries).toEqual([failure.revision]);
  await banner.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Scan saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(button("Take photo")).toBeEnabled();
  await expect(banner).toHaveCount(0);
  expect(retries).toEqual([failure.revision, nextRevision]);
  expect(uploads).toHaveLength(1);
});

test("a second tab replacing the pending slot cannot discard the first tab's immediate scan", async ({ page, context }) => {
  const { file, button, choose, uploads } = await immediateFixture(page);
  await page.reload();
  await choose();
  const other = await context.newPage();
  await other.goto("/home");
  await expect(other.getByRole("region", { name: "Unfinished scan" })).toBeVisible();
  await other.getByLabel("Camera image").setInputFiles(file);
  await expect(other.getByAltText("Selected cover")).toBeVisible();
  await button("Scan cover").click();
  await expect(page.getByRole("button", { name: /Record.*Example/ })).toBeVisible();
  expect(uploads).toHaveLength(1);
  await other.reload();
  await expect(other.getByRole("region", { name: "Unfinished scan" })).toBeVisible();
  await other.getByRole("button", { name: "Save for later" }).click();
  await expect(page.getByText("1 saved cover")).toBeVisible();
});

test("a blocked upgrade leaves the immediate scan usable and never reports a false save", async ({ page, context }) => {
  const { button, choose, uploads } = await immediateFixture(page);
  const old = await context.newPage();
  await old.goto("/profile");
  await page.goto("/profile");
  await old.evaluate(() => new Promise<void>((resolve, reject) => {
    const drop = indexedDB.deleteDatabase("deeg-scanner");
    drop.onerror = () => reject(drop.error);
    drop.onsuccess = () => {
      const open = indexedDB.open("deeg-scanner", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("covers");
      open.onsuccess = () => {
        Object.assign(window, { oldConnection: open.result });
        resolve();
      };
    };
  }));
  await page.goto("/home");
  await choose();
  await button("Save for later").click();
  await expect(page.getByText(/Couldn’t save this cover/)).toBeVisible();
  await expect(page.getByText(/Saved on this device for up to/)).toHaveCount(0);
  await button("Scan cover").click();
  await expect(page.getByRole("button", { name: /Record.*Example/ })).toBeVisible();
  expect(uploads).toHaveLength(1);
  await button("Discard cover").click();
  await choose();
  await expect(page.getByText(/Couldn’t save this photo on your device/)).toBeVisible();
  await old.close();
  // Wait for the browser to finish the previously blocked upgrade.
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const open = indexedDB.open("deeg-scanner", 2);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      open.result.close();
      resolve();
    };
  }));
  await button("Save for later").click();
  await expect(page.getByText("1 saved cover")).toBeVisible();
  await expect(page.getByText(/Couldn’t read saved covers/)).toHaveCount(0);
  expect(uploads).toHaveLength(1);
});

test("immediate scan keeps the same actions, provider and requests with empty, populated and paused queues", async ({ page }) => {
  const { button, choose, attempt, candidate, uploads } = await immediateFixture(page);
  const albumId = randomUUID();
  await page.route("**/api/albums/*/artwork", route => route.fulfill({ json: { artworkUrl: null } }));
  await page.route("**/api/scans/*/confirm", route => {
    expect(route.request().postDataJSON()).toEqual({ musicbrainzId: candidate.musicbrainzId });
    return route.fulfill({ json: { ...attempt, albumId, status: "completed", verified: candidate } });
  });
  const calls: string[] = [];
  page.on("request", req => {
    const path = new URL(req.url()).pathname;
    if (/^\/api\/(settings|usage|providers|scans)/.test(path)) calls.push(req.method() + " " + path);
  });
  await page.reload();
  const exercise = async () => {
    await expect(page.getByText("10 scans left today")).toBeVisible();
    calls.length = 0;
    await choose();
    await expect(page.getByRole("radio")).toHaveCount(0);
    await button("Scan cover").click();
    await page.getByRole("button", { name: /Record.*Example/ }).click();
    await expect(page.getByText("Scan saved", { exact: true })).toBeVisible();
    // A cached or already in-flight options read may be reused. No extra
    // eligibility round trip is allowed before an immediate submission.
    const reads = calls.filter(call => call.startsWith("GET"));
    expect([[], ["GET /api/providers", "GET /api/settings", "GET /api/usage"]]).toContainEqual(reads.sort());
    expect(calls.filter(call => !call.startsWith("GET"))).toEqual([
      "POST /api/scans", "POST /api/scans/" + attempt.id + "/confirm",
    ]);
    await button("Scan another cover").click();
    await choose();
    await button("Discard cover").click();
  };
  await exercise();
  for (let i = 0; i < 2; i++) {
    await choose();
    await button("Save for later").click();
    await expect(button("Take photo")).toBeEnabled();
  }
  await exercise();
  await expect(page.getByText("2 saved covers")).toBeVisible();
  const accepted = Promise.withResolvers<void>();
  const finish = Promise.withResolvers<void>();
  await page.route("**/api/scans", async route => {
    if (!route.request().headers()["x-saved-cover"]) return route.fallback();
    accepted.resolve();
    await finish.promise;
    await route.fulfill({ json: { ...attempt, id: randomUUID(), status: "completed", albumId } });
  });
  await button("Review").click();
  await button("Scan all 2 covers").click();
  await accepted.promise;
  await choose();
  await button("Scan cover").click();
  await expect(page.getByText("Paused for your individual scan.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Record.*Example/ })).toBeVisible();
  finish.resolve();
  await button("Discard cover").click();
  await expect(button("Resume")).toBeEnabled();
  await exercise();
  await expect(page.getByText("1 saved cover")).toBeVisible();
  await expect(button("Resume")).toBeEnabled();
  expect(new Set(uploads).size).toBe(4);
});

test("a draft moved in another tab cannot be submitted again from its old preview", async ({ page, context }) => {
  const { button, choose, uploads } = await immediateFixture(page);
  await page.reload();
  await choose();
  const other = await context.newPage();
  await other.goto("/home");
  await other.getByRole("button", { name: "Save for later" }).click();
  await expect(page.getByText("1 saved cover")).toBeVisible();
  await button("Scan cover").click();
  await expect(page.getByText(/saved for later in another tab/)).toBeVisible();
  await expect(button("Take photo")).toBeEnabled();
  expect(uploads).toEqual([]);
  await button("Review").click();
  await expect(page.getByAltText("Cover thumbnail")).toHaveCount(1);
});

test("offline capture keeps each shop, survives an aborted save and recovers an invalid branch", async ({ page, context }) => {
  const { button, file, attempt } = await immediateFixture(page);
  const shops = ["East Records", "West Records"].map((name, i) => ({
    name, id: randomUUID(), slug: "records-" + i, country: "GR", address: "Street", city: "City",
    neighbourhood: "Centre", contacts: {}, discoveries: 0, wanted: 0, lastScan: null,
  }));
  await page.route("**/api/shops", route => route.fulfill({ json: shops }));
  const posted: (string | null)[] = [];
  await page.route("**/api/scans", async route => {
    const req = route.request();
    const form = await new Response(new Uint8Array(req.postDataBuffer()!), {
      headers: { "Content-Type": req.headers()["content-type"] },
    }).formData();
    posted.push(form.get("shopId") as string | null);
    if (posted.length === 1) return route.fulfill({ status: 400, json: {
      error: { code: "INVALID_SHOP", message: "Closed", retryable: false },
    } });
    return route.fulfill({ json: { ...attempt, status: "completed", albumId: randomUUID() } });
  });
  await page.reload();
  await button("Choose shop").click();
  await page.getByRole("button", { name: /East Records/ }).click();
  await context.setOffline(true);
  await page.getByLabel("Gallery image").setInputFiles(file);
  await expect(page.getByAltText("Selected cover")).toBeVisible();
  await page.evaluate(() => {
    const add = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (...args) {
      const result = add.apply(this, args);
      if (this.name === "saved") {
        this.transaction.abort();
        IDBObjectStore.prototype.add = add;
      }
      return result;
    };
  });
  await button("Save for later").click();
  await expect(page.getByText(/Couldn’t save this cover/)).toBeVisible();
  await expect(page.getByAltText("Selected cover")).toBeVisible();
  await expect(page.getByText(/Saved on this device for up to/)).toHaveCount(0);
  await button("Save for later").click();
  await page.getByRole("button", { name: /Digging at/ }).click();
  await page.getByRole("button", { name: /West Records/ }).click();
  await page.getByLabel("Camera image").setInputFiles(file);
  await button("Save for later").click();
  await expect(page.getByText("2 saved covers")).toBeVisible();
  await context.setOffline(false);
  await page.reload();
  await button("Review").click();
  const rows = page.getByRole("region", { name: "Saved covers" }).getByRole("article");
  await expect(rows).toHaveText([/East Records/, /West Records/]);
  expect(posted).toEqual([]);
  await button("Scan all 2 covers").click();
  await expect(page.getByText("1 saved cover")).toBeVisible();
  await button("Change cover shop").click();
  await button("Use no shop").click();
  await button("Scan all 1 cover").click();
  await expect(page.getByText(/0 remaining/)).toBeVisible();
  expect(posted).toEqual([shops[0].id, shops[1].id, null]);
});

test("session loss, throttling and failed personal keys pause without switching billing or advancing", async ({ page }) => {
  const { button, choose, attempt } = await immediateFixture(page);
  let signedIn = true;
  await page.route("**/api/settings", route => {
    if (!signedIn && route.request().headers()["x-expected-account"]) {
      return route.fulfill({ status: 401, json: {
        error: { code: "UNAUTHORIZED", message: "Sign in to continue.", retryable: false },
      } });
    }
    return route.fulfill({ json: { preferredProvider: "gemini", billingMode: "byok" } });
  });
  await page.route("**/api/providers", route => route.fulfill({ json: [
    { provider: "gemini", byok: true, hosted: true, hasCredential: true },
  ] }));
  const keys: string[] = [];
  await page.route("**/api/scans", route => {
    const headers = route.request().headers();
    keys.push(headers["idempotency-key"]);
    expect(headers["x-expected-billing-mode"]).toBe("byok");
    if (keys.length === 1) return route.fulfill({ status: 429, json: {
      error: { code: "RATE_LIMIT", message: "Please wait a minute.", retryable: true },
    } });
    return route.fulfill({ status: 400, json: {
      ...attempt, candidates: [], status: "failed", retry: "image",
      error: { code: "AI_INVALID_KEY", message: "Check your key.", retryable: false },
    } });
  });
  await page.reload();
  for (let i = 0; i < 2; i++) {
    await choose();
    await button("Save for later").click();
    await expect(button("Take photo")).toBeEnabled();
  }
  await button("Review").click();
  signedIn = false;
  await button("Scan all 2 covers").click();
  await expect(page.getByText("Sign in to continue.")).toBeVisible();
  expect(keys).toEqual([]);
  signedIn = true;
  await button("Resume").click();
  await expect(page.getByText("Please wait a minute.")).toBeVisible();
  expect(keys).toHaveLength(1);
  await button("Resume").click();
  await expect(page.getByRole("button", { name: /Retry original photo/ })).toBeVisible();
  await expect(page.getByText("1 cover left in this batch.")).toBeVisible();
  await expect(page.getByAltText("Cover thumbnail")).toHaveCount(2);
  expect(keys).toEqual([keys[0], keys[0]]);
});
