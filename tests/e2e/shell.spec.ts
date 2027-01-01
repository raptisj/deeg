import sharp from "sharp";
import { test, expect, type Page } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { testAuth } from "../test-auth";

function hasDraft(page: Page) {
  return page.evaluate(() => new Promise<boolean>((resolve, reject) => {
    const open = indexedDB.open("deeg-scanner");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const count = db.transaction("covers").objectStore("covers").count();
      count.onsuccess = () => resolve(count.result > 0);
      count.onerror = () => reject(count.error);
      db.close();
    };
  }));
}

const information = [
  ["About", "About deeg", "/about"],
  ["Contact", "Contact & support", "/contact"],
  ["Privacy", "Privacy Policy", "/privacy"],
  ["Terms", "Terms of Use", "/terms"],
];

test("visitors can read every information page without signing in", async ({ page }) => {
  await page.goto("/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link")).toHaveCount(information.length);
  for (const [label, title, path] of information) {
    await footer.getByRole("link", { name: label, exact: true }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
    await expect(page.locator('a[href*="github.com"]')).toHaveCount(0);
    await expect(page.locator("body")).not.toContainText(/github|open[- ]source|AGPL/i);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("banner").getByRole("link", { name: "deeg" }).click();
    await expect(page).toHaveURL("/");
  }
});

test("visitors can discover deeg and reach sign-in", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
    "See a record. Know its sound.",
  );
  await expect(page.getByRole("link", { name: "Sign in" })).toHaveAttribute(
    "href",
    "/sign-in",
  );
  await expect(
    page.getByRole("img", { name: /Example album discovery/ }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const start = page.getByRole("link", { name: "Try deeg" });
  await expect(start).toBeInViewport({ ratio: 1 });
  await start.click();
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("featured sleeve and phone loop together every five seconds", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T00:00:00Z") });
  await page.clock.pauseAt(new Date("2026-01-01T00:01:00Z"));
  await page.goto("/");
  const gallery = page.getByRole("region", { name: "Featured albums" });
  await expect(gallery.getByRole("button")).toHaveCount(0);
  const preview = gallery.getByRole("img");
  await expect(preview).toHaveAccessibleName(
    /Saxophone Colossus by Sonny Rollins/,
  );
  await page.clock.fastForward(4999);
  await expect(preview).toHaveAccessibleName(
    /Saxophone Colossus by Sonny Rollins/,
  );
  for (const [ms, title, artist] of [
    [1, "Music Has the Right to Children", "Boards of Canada"],
    [5000, "Goldberg Variations", "Glenn Gould"],
    [5000, "Saxophone Colossus", "Sonny Rollins"],
  ] as const) {
    await page.clock.fastForward(ms);
    await expect(preview).toHaveAccessibleName(
      new RegExp(title + " by " + artist),
    );
    const slide = gallery.locator('[aria-hidden="false"]');
    await expect(slide).toContainText(title);
    const images = slide.locator("img");
    await expect(images).toHaveCount(2);
    expect(await images.first().getAttribute("src")).toEqual(
      await images.last().getAttribute("src"),
    );
  }
});

test("landing arrow moves on hover with either motion preference", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "Touch navigation has no hover");
  await page.goto("/");
  const link = page.getByRole("link", { name: "Try deeg" });
  const arrow = link.locator("svg");
  const position = () =>
    arrow.evaluate((node) => node.getBoundingClientRect().x);
  const start = await position();
  for (const reducedMotion of ["reduce", "no-preference"] as const) {
    await page.emulateMedia({ reducedMotion });
    await link.hover();
    await expect.poll(position).toBeGreaterThan(start);
    await page.mouse.move(0, 0);
    await expect.poll(position).toBe(start);
  }
});

test("anonymous users cannot access any dashboard page", async ({ page }) => {
  for (const path of [
    "/history",
    "/home",
    ...(process.env.PUBLIC_DISCOVER_ENABLED === "true" ? [] : ["/discover"]),
    "/library",
    "/profile",
    "/settings",
    "/albums/example",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/sign-in$/);
  }
  await expect(
    page.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  const terms = page.getByRole("link", { name: "Terms of Use" });
  const privacy = page.getByRole("link", { name: "Privacy Policy" });
  await expect(terms).toHaveAttribute("href", "/terms");
  await expect(privacy).toHaveAttribute("href", "/privacy");
  await page.getByText("Create account").click();
  await expect(page.getByLabel("Name")).toBeVisible();
  await expect(terms).toBeVisible();
  await expect(privacy).toBeVisible();
  await page.getByText("Back to sign in").click();
  await page.getByText("Forgot password?").click();
  await expect(terms).toHaveCount(0);
  await expect(privacy).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Send reset link" }),
  ).toBeVisible();
});

test.describe("verified account", () => {
  test.beforeEach(async ({ page }) => {
    const { register, pool } = testAuth();
    const email = randomUUID() + "@example.com";
    const password = randomUUID();
    try {
      await (
        await register(email, password)
      )();
    } finally {
      await pool.end();
    }
    await page.goto("/sign-in");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/home$/);
  });

  test("metadata search validates the query and fails closed without a configured contact", async ({
    page,
  }) => {
    for (const query of [
      "",
      "q=+",
      "q=one&q=two",
      "artist=one",
      "q=one&userId=other",
      "q=one&title=two",
    ]) {
      const response = await page.request.get("/api/albums/search?" + query);
      expect(response.status()).toBe(400);
      expect((await response.json()).error.code).toBe("INVALID_INPUT");
    }
    const response = await page.request.get(
      "/api/albums/search?artist=A&title=B",
    );
    expect(response.status()).toBe(503);
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(await response.json()).toMatchObject({
      requestId: response.headers()["x-request-id"],
      error: { code: "UNAVAILABLE", retryable: true },
    });
  });

  test("AI settings enforce origin and ownership and persist explicit billing selection", async ({
    page,
  }) => {
    await page.goto("/settings");
    const headers = { origin: new URL(page.url()).origin };
    const data = { preferredProvider: "openai", billingMode: "hosted" };
    const request = page.request;
    await expect(page.getByText("To do: Verify your email")).toHaveCount(0);
    await expect(page.getByText("No provider selected.")).toBeVisible();
    const showByok = process.env.SHOW_BYOK === "true";
    if (showByok) {
      await expect(page.getByLabel("OpenAI API key")).toHaveAttribute(
        "type",
        "password",
      );
    } else {
      await expect(
        page.locator("#personal-keys, input[name=apiKey]"),
      ).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(
        /personal API keys|key saved/i,
      );
    }
    expect(
      (
        await request.patch("/api/settings", {
          data,
          headers: { origin: "https://example.invalid" },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.patch("/api/settings", {
          data: { ...data, userId: "other" },
          headers,
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await request.patch("/api/settings", {
          data: { ...data, billingMode: "byok" },
          headers,
        })
      ).status(),
    ).toBe(409);
    const invalid = await request.post("/api/providers/credentials", {
      data: { provider: "unknown", apiKey: "invalid fixture" },
      headers,
    });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: { code: "INVALID_INPUT" },
      requestId: expect.any(String),
    });
    expect((await invalid.text()).includes("invalid fixture")).toBe(false);
    const providers = await request.get("/api/providers");
    expect(providers.headers()["cache-control"]).toContain("no-store");
    expect(await providers.json()).toEqual([
      { provider: "openai", byok: true, hosted: true, hasCredential: false },
      { provider: "gemini", byok: true, hosted: true, hasCredential: false },
    ]);
    const picker = page.getByRole("combobox", { name: "Default provider" });
    const save = page.getByRole("button", { name: "Save default" });
    const current = page
      .locator('[aria-live="polite"]')
      .filter({ hasText: "Current default" });
    await expect(save).toBeDisabled();
    await expect(picker).toHaveText("Choose a provider");
    const width = (await picker.boundingBox())!.width;
    expect(width).toBeLessThanOrEqual(300);
    await picker.click();
    const menu = page.getByRole("listbox");
    await expect(menu).toBeVisible();
    expect((await menu.boundingBox())!.width).toBe(width);
    await expect(menu.getByRole("option")).toHaveText([
      "OpenAI · Hosted",
      "Google Gemini · Hosted",
    ]);
    await menu.getByRole("option", { name: "Google Gemini · Hosted" }).click();
    await expect(current).toContainText("No provider selected.");
    await save.click();
    await expect(current).toContainText("Google Gemini · Hosted");
    await expect(save).toBeDisabled();
    await picker.press("Enter");
    await expect(menu).toBeVisible();
    await page.keyboard.press("Home");
    await expect(
      menu.getByRole("option", { name: "OpenAI · Hosted" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(picker).toHaveText("OpenAI · Hosted");
    await expect(current).toContainText("Google Gemini · Hosted");
    const saving = Promise.withResolvers<void>();
    await page.route(
      "**/api/settings",
      async (route) => {
        await saving.promise;
        await route.fulfill({ status: 503, json: {} });
      },
      { times: 1 },
    );
    const size = await save.boundingBox();
    await save.click();
    await expect(save.locator("svg")).toBeVisible();
    await expect(save).toBeDisabled();
    await expect(page.getByText("Updating…")).toHaveClass(/sr-only/);
    expect((await save.boundingBox())!.width).toBe(size!.width);
    saving.resolve();
    await expect(page.getByText(/Couldn’t update AI settings/)).toBeVisible();
    const toast = page.locator('[data-slot="toast"]');
    await expect(toast).toHaveText("Settings weren’t saved.");
    await expect(current).toContainText("Google Gemini · Hosted");
    await save.click();
    await expect(current).toContainText("OpenAI · Hosted");
    await expect(toast).toHaveText("Default provider saved.");
    await page.reload();
    await expect(current).toContainText("OpenAI · Hosted");
    await expect(picker).toHaveText("OpenAI · Hosted");
    await expect(save).toBeDisabled();
    expect(await (await request.get("/api/settings")).json()).toEqual(data);
    expect(await (await request.get("/api/usage")).json()).toEqual({
      used: 0,
      limit: 1,
      hostedAvailable: true,
      resetAt: expect.any(String),
    });
    await expect(
      page.getByRole("progressbar", { name: "Hosted scans used today" }),
    ).toHaveAttribute("aria-valuemax", "1");
    await expect(
      page.getByText(/Resets at midnight UTC .*in .*m/),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText(
      /budget|spending limit|\$/i,
    );
    expect(
      (
        await request.delete("/api/providers/credentials/openai", { headers })
      ).status(),
    ).toBe(204);

    await test.step("Home distinguishes daily limits from temporary unavailability and refreshes at reset", async () => {
      const buffer = await sharp({
        create: { width: 48, height: 48, channels: 3, background: "blue" },
      })
        .png()
        .toBuffer();
      const file = { name: "cover.png", mimeType: "image/png", buffer };
      const usage = {
        limit: 10,
        used: 10,
        hostedAvailable: true,
        resetAt: new Date(Date.now() + 4000).toISOString(),
      };
      await page.route("**/api/usage", (route) =>
        route.fulfill({ json: usage }),
      );
      await page.goto("/home");
      const scan = page.getByRole("button", { name: "Scan cover" });
      const key = page.getByRole("link", {
        name: "Use your own API key in Settings",
      });
      const camera = page.getByRole("button", { name: "Take photo" });
      const gallery = page.getByRole("button", { name: "Choose image" });
      await expect(page.getByText(/reached your daily scan limit/)).toBeVisible();
      await expect(page.getByText(/Resets at midnight UTC .*in .*m/)).toBeVisible();
      await expect(camera).toBeEnabled();
      await expect(gallery).toBeEnabled();
      await expect(page.getByLabel("Camera image")).toBeEnabled();
      await expect(page.getByLabel("Gallery image")).toBeEnabled();
      if (showByok)
        await expect(key).toHaveAttribute("href", "/settings#personal-keys");
      else await expect(key).toHaveCount(0);
      usage.used = 0;
      usage.resetAt = new Date(Date.now() + 86400000).toISOString();
      await expect(page.getByText("10 scans left today")).toBeVisible({ timeout: 8000 });
      await expect(camera).toBeEnabled();
      await expect(gallery).toBeEnabled();
      await expect(camera).toBeVisible();
      await expect(gallery).toBeVisible();
      expect(await camera.evaluate(el => el.getBoundingClientRect().width)).toBe(
        await gallery.evaluate(el => el.getBoundingClientRect().width),
      );
      await expect(page.getByText(/Resets at midnight UTC/)).toHaveCount(0);

      usage.used = 8;
      usage.hostedAvailable = false;
      await page.getByLabel("Gallery image").setInputFiles(file);
      await expect(
        page.getByText(/Scanning is temporarily unavailable/),
      ).toBeVisible();
      await expect(page.locator("main")).not.toContainText(
        /budget|spending limit|daily hosted scan limit|\$/i,
      );
      await expect(scan).toBeDisabled();
      await expect(key).toBeVisible({ visible: showByok });
      usage.hostedAvailable = true;
      await page.getByRole("button", { name: "Discard cover" }).click();
      await expect(
        page.getByText("2 scans left today", { exact: true }),
      ).toBeVisible();
      await page.route("**/api/scans", (route) =>
        route.fulfill({
          status: 429,
          json: {
            id: randomUUID(),
            revision: randomUUID(),
            status: "failed",
            candidates: [],
            albumId: null,
            verified: null,
            retry: "image",
            error: {
              code: "AI_HOSTED_UNAVAILABLE",
              message:
                "The hosted service is temporarily unavailable. Try again after midnight UTC.",
              retryable: false,
            },
          },
        }),
      );
      await page.getByLabel("Camera image").setInputFiles(file);
      await expect(scan).toBeEnabled();
      await expect(page.getByText(/scans left today/)).toHaveCount(0);
      await scan.click();
      await expect(key).toBeVisible({ visible: showByok });
      await expect(
        page.getByRole("button", { name: /Retry recognition/ }),
      ).toHaveCount(0);
      await expect(page.getByText(/hosted service is temporarily unavailable/)).toBeVisible();
      await expect(page.getByLabel("Search by artist or album")).toHaveCount(0);
    });

    await test.step("a camera photo survives interrupted requests and recognition retries", async () => {
      await page.unroute("**/api/scans");
      await page.route("**/api/settings", route => route.fulfill({
        json: { preferredProvider: "gemini", billingMode: "hosted" },
      }));
      const attempt = {
        id: randomUUID(), revision: randomUUID(), candidates: [],
        albumId: null, verified: null,
      };
      const keys: string[] = [];
      await page.route("**/api/scans", route => {
        keys.push(route.request().headers()["idempotency-key"]);
        if (keys.length === 1) return route.abort("connectionreset");
        if (keys.length === 2) return route.fulfill({ status: 504, body: "Gateway timeout" });
        return route.fulfill({
          status: 503,
          json: {
            ...attempt, status: "failed", retry: "image",
            error: {
              code: "AI_UNAVAILABLE", retryable: true,
              message: "Cover recognition with Gemini is temporarily unavailable. Try again later.",
            },
          },
        });
      });
      await page.route("**/api/scans/*/retry", route => {
        expect(route.request().headers()["idempotency-key"]).toBe(attempt.revision);
        expect(route.request().headers()["content-type"]).toContain("multipart/form-data");
        return route.fulfill({
          json: { ...attempt, status: "needs_confirmation", retry: null, error: null,
            suggestion: { title: "Petrichor", artist: "Andreas Polyzogopoulos" } },
        });
      });
      await page.goto("/home");
      await expect(page.getByText("2 scans left today")).toBeVisible();
      const buffer = await sharp({
        create: { width: 48, height: 48, channels: 3, background: "blue" },
      }).png().toBuffer();
      await page.getByLabel("Camera image").setInputFiles({
        name: "cover.png", mimeType: "image/png", buffer,
      });
      const preview = page.getByAltText("Selected cover");
      const banner = page.getByRole("region", { name: "Unfinished scan" });
      const resume = banner.getByRole("button", { name: "Try again" });
      const thumbnail = banner.getByAltText("Saved cover");
      const saved = page.getByText(/Saved on this device until/);
      await expect(preview).toBeVisible();
      await expect(saved).toHaveCount(0);
      await page.reload();
      await expect(thumbnail).toBeVisible();
      expect(keys).toHaveLength(0);
      await page.getByRole("button", { name: "Scan cover" }).click();
      await expect(page.getByText(/Couldn’t reach Deeg/)).toBeVisible();
      await page.reload();
      await expect(resume).toBeVisible();
      await expect(preview).toHaveCount(0);
      const picker = page.getByRole("button", { name: "Take photo" });
      await expect(picker).toBeEnabled();
      await expect(page.getByRole("button", { name: "Choose image" })).toBeEnabled();
      const bounds = await banner.boundingBox();
      expect(bounds!.y + bounds!.height).toBeLessThan((await picker.boundingBox())!.y);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      expect(keys).toHaveLength(1);
      const retry = page.getByRole("button", { name: "Retry scan" });
      await resume.click();
      await expect(page.getByText(/request timed out/)).toBeVisible();
      await expect(banner).toHaveCount(0);
      await expect(preview).toBeVisible();
      await retry.click();
      await expect(page.getByText(/Cover recognition is temporarily unavailable/)).toBeVisible();
      await expect(saved).toHaveCount(0);
      await page.reload();
      await expect(banner.getByText(/may incur charges/)).toBeVisible();
      const src = await thumbnail.getAttribute("src");
      expect(keys[0]).toBeTruthy();
      expect(keys).toEqual([keys[0], keys[0], keys[0]]);
      await resume.click();
      await expect(page.getByText("Suggestion · Unverified")).toBeVisible();
      await expect(page.getByText("Petrichor", { exact: true })).toBeVisible();
      await expect(page.getByText(/Andreas Polyzogopoulos/)).toBeVisible();
      await expect(page.getByLabel("Search by artist or album")).toHaveCount(0);
      await page.getByRole("button", { name: "Edit details" }).click();
      await expect(page.getByLabel("Album title")).toHaveValue("Petrichor");
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(preview).toHaveCount(0);
      await expect.poll(() => page.evaluate(async url =>
        fetch(url).then(() => true, () => false), src!)).toBe(false);
      await expect.poll(() => hasDraft(page)).toBe(true);
      await page.getByRole("button", { name: "Discard cover" }).click();
      await expect.poll(() => hasDraft(page)).toBe(false);

      const file = { name: "cover.png", mimeType: "image/png", buffer };
      await page.reload();
      await expect(page.getByText("2 scans left today")).toBeVisible();
      await page.getByLabel("Gallery image").setInputFiles(file);
      await expect(preview).toBeVisible();
      await page.reload();
      await banner.getByRole("button", { name: "Discard" }).click();
      await expect(banner).toHaveCount(0);
      await expect(picker).toBeEnabled();
      await expect.poll(() => hasDraft(page)).toBe(false);

      const other = await page.context().newPage();
      await other.goto("/home");
      await expect(other.getByText(/scans? left today/)).toBeVisible();
      await other.getByLabel("Gallery image").setInputFiles(file);
      await expect(other.getByAltText("Selected cover")).toBeVisible();
      await other.close();
      await page.reload();
      await expect(thumbnail).toBeVisible();
      // Simulate a previous account's draft in the same browser profile.
      await page.evaluate(() => new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("deeg-scanner");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const db = open.result;
          const tx = db.transaction("covers", "readwrite");
          const store = tx.objectStore("covers");
          const read = store.get("pending");
          read.onsuccess = () => store.put({ ...read.result, owner: "other-account" }, "pending");
          tx.oncomplete = () => resolve();
          tx.onabort = () => reject(tx.error);
          db.close();
        };
      }));
      await page.reload();
      await expect.poll(() => hasDraft(page)).toBe(false);
      await expect(banner).toHaveCount(0);

      await page.getByLabel("Gallery image").setInputFiles(file);
      await expect(preview).toBeVisible();
      await page.clock.setFixedTime(new Date(Date.now() + 25 * 60 * 60 * 1000));
      await page.reload();
      await expect.poll(() => hasDraft(page)).toBe(false);
      await expect(banner).toHaveCount(0);
      await page.addInitScript(() => {
        Object.defineProperty(window, "indexedDB", { value: undefined });
      });
      await page.reload();
      await expect(page.getByText("2 scans left today")).toBeVisible();
      await page.getByLabel("Camera image").setInputFiles(file);
      await expect(page.getByText(/Couldn’t save this photo on your device/)).toBeVisible();
      await expect(preview).toBeVisible();
      await expect(page.getByRole("button", { name: "Scan cover" })).toBeEnabled();
      expect(keys).toHaveLength(3);
    });
  });

  test("signed-in visitors can open Home from the landing page and primary navigation fits the screen", async ({
    page,
    isMobile,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName(
      "See a record. Know its sound.",
    );
    await expect(page).toHaveURL("/");
    await expect(
      page.getByRole("link", { name: "Home", exact: true }),
    ).toHaveAttribute("href", "/home");
    const install = page.getByRole("button", { name: "Install deeg" });
    await expect(install).toBeInViewport({ ratio: 1 });
    await page.getByRole("link", { name: "Open deeg" }).click();
    await expect(page).toHaveURL(/\/home$/);
    const nav = page.getByRole("navigation", { name: "Primary" });
    await expect(nav).toBeVisible();
    await expect(install).toBeInViewport({ ratio: 1 });
    for (const name of ["Take photo", "Choose image"]) {
      const button = page.getByRole("button", { name });
      await expect(button).toBeInViewport({ ratio: 1 });
      if (isMobile) {
        const bottom = await button.evaluate(
          (el) => el.getBoundingClientRect().bottom,
        );
        expect(bottom).toBeLessThan(
          await nav.evaluate((el) => el.getBoundingClientRect().top),
        );
      }
    }
    await expect(page.getByLabel("Camera image")).toHaveAttribute(
      "capture",
      "environment",
    );
    await expect(page.getByLabel("Gallery image")).not.toHaveAttribute(
      "capture",
    );
    const buffer = await sharp({
      create: { width: 48, height: 48, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    const file = { name: "fixture.png", mimeType: "image/png", buffer };
    const headers = {
      origin: new URL(page.url()).origin,
      "Idempotency-Key": randomUUID(),
    };
    expect(
      (
        await page.request.post("/api/scans", {
          headers: { ...headers, origin: "https://example.invalid" },
          multipart: { image: file },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await page.request.post("/api/scans", {
          headers,
          multipart: { image: { ...file, mimeType: "image/jpeg" } },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await page.request.post("/api/scans", {
          headers: {
            ...headers,
            "X-Scan-Provider": "unknown",
            "X-Expected-Billing-Mode": "hosted",
          },
          multipart: { image: file },
        })
      ).status(),
    ).toBe(400);
    await page.getByLabel("Gallery image").setInputFiles(file);
    await expect(
      page.getByRole("link", { name: /Set up scanning/ }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Discard cover" }).click();
    // Simulate settings that are no longer available on the server.
    await page.route(
      "**/api/providers",
      (route) =>
        route.fulfill({
          json: [
            {
              provider: "openai",
              byok: true,
              hosted: true,
              hasCredential: false,
            },
            {
              provider: "gemini",
              byok: true,
              hosted: false,
              hasCredential: false,
            },
          ],
        }),
      { times: 1 },
    );
    await page.route("**/api/settings", (route) =>
      route.fulfill({
        json: {
          preferredProvider: "openai",
          billingMode: "hosted",
        },
      }),
    );
    await page.getByLabel("Gallery image").setInputFiles(file);
    await expect(
      page.getByRole("button", { name: "Scan cover" }),
    ).toBeEnabled();
    await expect(page.getByRole("radio")).toHaveCount(0);
    const started = page.waitForResponse((response) =>
      response.url().endsWith("/api/scans"),
    );
    await page.getByRole("button", { name: "Scan cover" }).click();
    const result = await (await started).json();
    expect(result).toMatchObject({
      status: "failed",
      error: { code: "AI_NOT_CONFIGURED" },
    });
    expect((await page.request.get("/api/scans/" + result.id)).status()).toBe(
      200,
    );
    const retry = page.waitForResponse((response) =>
      response.url().endsWith("/retry"),
    );
    await page.getByRole("button", { name: /Retry recognition/ }).click();
    expect((await (await retry).json()).id).toBe(result.id);
    const item = {
      musicbrainzId: randomUUID(),
      artist: "Example",
      title: "Test",
      firstReleaseDate: "1971",
    };
    const albumId = randomUUID();
    const coverUrl = "https://coverartarchive.org/release-group/" + item.musicbrainzId + "/front-500";
    await page.route("**/api/albums/*/artwork", (route) =>
      route.fulfill({ json: { artworkUrl: route.request().url().endsWith("/" + albumId + "/artwork") ? coverUrl : null } }),
    );
    await page.route(coverUrl, (route) => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"/>',
    }));
    await page.getByRole("button", { name: "Discard cover" }).click();
    await page.route("**/api/scans", route => route.fulfill({ json: {
      ...result, status: "needs_confirmation", retry: null, error: null,
      candidates: [item], candidateArtwork: { [item.musicbrainzId]: coverUrl },
    } }), { times: 1 });
    await page.getByLabel("Gallery image").setInputFiles(file);
    await page.getByRole("button", { name: "Scan cover" }).click();
    await page.route("**/api/scans/*/confirm", (route) => {
      expect(route.request().postDataJSON()).toEqual({
        musicbrainzId: item.musicbrainzId,
      });
      return route.fulfill({
        json: {
          ...result,
          status: "completed",
          verified: item,
          feedback: { kind: "have" },
          albumId,
          error: null,
          retry: null,
        },
      });
    });
    const manualMatch = page.getByRole("button", { name: /Test.*Example/ });
    await expect(manualMatch.locator("img")).toHaveJSProperty("naturalWidth", 50);
    await manualMatch.click();
    const savedScan = page.getByRole("status").filter({ hasText: "Scan saved" });
    await expect(savedScan.getByText("Scan saved")).toBeVisible();
    await expect(savedScan.getByText("You already have this album")).toBeVisible();
    const thumbnail = savedScan.locator("img");
    await expect(thumbnail).toHaveAttribute("src", coverUrl);
    await expect(thumbnail).toHaveJSProperty("naturalWidth", 50);
    await expect(thumbnail).toHaveCSS("width", "48px");
    await expect(page.locator('[data-slot="toast"]')).toHaveText(
      "Scan added to History.",
    );
    await expect(
      page.getByRole("link", { name: "View album" }),
    ).toHaveAttribute("href", /^\/albums\/[a-f0-9-]+$/);
    await page.getByRole("button", { name: "Scan another cover" }).click();
    await expect(
      page.getByRole("button", { name: "Take photo" }),
    ).toBeVisible();
    await page.route("**/api/scans", (route) => {
      const headers = route.request().headers();
      expect(headers["x-scan-provider"]).toBe("openai");
      expect(headers["x-expected-billing-mode"]).toBe("hosted");
      return route.fulfill({
        json: {
          ...result,
          status: "completed",
          verified: item,
          feedback: { kind: "want" },
          albumId: randomUUID(),
          error: null,
          retry: null,
          recognitionProvider: "openai",
        },
      });
    });
    const remaining = page.getByText("1 scan left today", { exact: true });
    await expect(remaining).toBeVisible();
    await page.getByLabel("Gallery image").setInputFiles(file);
    await expect(page.getByRole("button", { name: "Scan cover" })).toBeVisible();
    await expect(remaining).toHaveCount(0);
    await expect(page.getByRole("radio")).toHaveCount(0);
    await expect(
      page.getByText(
        /behind the cover|Photograph a vinyl|AI provider for this|Scanning sends|Resets at midnight|Hosted ·/i,
      ),
    ).toHaveCount(0);
    await page.getByRole("button", { name: "Scan cover" }).click();
    await expect(savedScan.getByText("On your wantlist")).toBeVisible();
    await expect(savedScan.locator("svg.lucide-disc-3")).toBeVisible();
    await expect(savedScan.locator("img")).toHaveCount(0);
    await page.getByRole("button", { name: "Scan another cover" }).click();
    await page.getByLabel("Gallery image").setInputFiles(file);
    await expect(
      page.getByRole("button", { name: "Scan cover" }),
    ).toBeEnabled();
    const suggestion = {
      ...item,
      musicbrainzId: randomUUID(),
      title: "Suggested",
    };
    const suggestionCover = "https://coverartarchive.org/release-group/" + suggestion.musicbrainzId + "/front-500";
    await page.route(suggestionCover, (route) => route.fulfill({ status: 404 }));
    await page.route(
      "**/api/scans",
      (route) =>
        route.fulfill({
          json: {
            ...result,
            status: "needs_confirmation",
            candidates: [suggestion],
            candidateArtwork: { [suggestion.musicbrainzId]: suggestionCover },
            error: null,
            retry: null,
          },
        }),
      { times: 1 },
    );
    await page.getByRole("button", { name: "Scan cover" }).click();
    const match = page.getByRole("button", { name: /Suggested.*Example/ });
    await expect(page.getByText("Is this your record?")).toBeVisible();
    const manual = page.getByText("Enter details");
    const searchField = page.getByLabel("Album title");
    await expect(match).toBeVisible();
    await expect(match.locator("svg.lucide-disc-3")).toBeVisible();
    await expect(match.locator("img")).toHaveCount(0);
    await expect(searchField).toBeHidden();
    await match.focus();
    await page.keyboard.press("Tab");
    await expect(manual).toBeFocused();
    await page.keyboard.press("Enter");
    await searchField.fill("Test");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(match).toBeVisible();
    await expect(searchField).toBeHidden();
    await page.getByRole("button", { name: "Discard cover" }).click();
    for (const [coverIssue, message] of [
      ["not_a_cover", "doesn’t look like an album cover"],
      ["unclear", "couldn’t see the cover clearly"],
      ["unrecognized", "couldn’t identify this album"],
    ]) {
      await page.route(
        "**/api/scans",
        (route) =>
          route.fulfill({
            json: {
              ...result,
              status: "needs_confirmation",
              coverIssue,
              error: null,
              retry: null,
            },
          }),
        { times: 1 },
      );
      await page.getByLabel("Gallery image").setInputFiles(file);
      await page.getByRole("button", { name: "Scan cover" }).click();
      await expect(page.getByText(message)).toBeVisible();
      await expect(searchField).toHaveCount(
        coverIssue === "not_a_cover" ? 0 : 1,
      );
      const chooser = page.waitForEvent("filechooser");
      await page.getByRole("button", { name: "Retake photo" }).click();
      await (await chooser).setFiles(file);
      await expect(
        page.getByRole("button", { name: "Scan cover" }),
      ).toBeVisible();
      await page.getByRole("button", { name: "Discard cover" }).click();
    }
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await expect(nav.getByRole("link")).toHaveText(["Home", "Library", "Discover"]);
    const profile = page.getByRole("banner").getByRole("link", { name: "Profile" });
    for (const name of ["Library", "Discover", "Profile"]) {
      const link = name === "Profile" ? profile : nav.getByRole("link", { name });
      await expect(link).toBeInViewport({ ratio: 1 });
      await link.click();
      await expect(
        page.getByRole("heading", { name, exact: true }),
      ).toBeVisible();
      await expect(link).toHaveAttribute("aria-current", "page");
      if (name === "Discover") {
        await expect(page.getByRole("heading", { name: "Record shops" })).toBeVisible();
        await expect(page.getByRole("button", { name: "Take photo" })).toHaveCount(0);
        const box = (await profile.boundingBox())!;
        expect(box.y).toBeLessThan(50);
        expect(box.x).toBeGreaterThan(page.viewportSize()!.width / 2);
      }
      const settings = page.getByRole("link", { name: "Settings", exact: true });
      if (name === "Profile") {
        await expect(settings).toHaveCount(1);
        await expect(page.getByRole("banner").getByRole("link", { name: "Settings" })).toHaveCount(0);
        await expect(
          page.getByRole("heading", { name: "Test", exact: true }),
        ).toBeVisible();
        await expect(page.getByText(/@example.com/)).toBeVisible();
        await expect(page.getByText("Email verified")).toBeVisible();
        await expect(
          page.getByRole("button", { name: "Sign out" }),
        ).toBeVisible();
        const account = page.locator('[data-slot="card"]').filter({ hasText: /@example\.com/ });
        const history = page.getByRole("link", { name: "History", exact: true });
        await expect(history).toBeInViewport({ ratio: 1 });
        await expect(account.getByRole("link", { name: "History" })).toHaveCount(0);
        await expect(history).toHaveAccessibleDescription("View your scans and verified searches.");
        const profileLinks = page.locator('[data-slot="card"]').filter({ has: history });
        const help = page.getByRole("navigation", { name: "Help & information" });
        for (const [, title, path] of information) {
          await expect(help.getByRole("link", { name: title })).toHaveAttribute("href", path);
        }
        await expect(profileLinks.getByRole("link")).toHaveCount(2);
        await expect(profileLinks.getByRole("link").nth(0)).toHaveAccessibleName("History");
        await expect(profileLinks.getByRole("link").nth(1)).toHaveAccessibleName("Settings");
        await expect(settings).toHaveAccessibleDescription("Manage your scan settings and billing.");
        await expect(settings).toHaveAttribute("href", "/settings");
        await history.click();
        await expect(page).toHaveURL(/\/history$/);
        await expect(page.getByRole("heading", { name: "History", exact: true })).toBeVisible();
        await expect(nav.getByRole("link", { name: "History", exact: true })).toHaveCount(0);
      } else {
        await expect(settings).toHaveCount(0);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    await nav.getByRole("link", { name: "Home" }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("What’s behind the cover?");
    const cached = await page.evaluate(async () => {
      const entries = await Promise.all(
        (await caches.keys()).map(async (key) =>
          (await caches.open(key)).keys(),
        ),
      );
      return entries
        .flat()
        .map(
          (entry) => new URL(entry.url).pathname + new URL(entry.url).search,
        );
    });
    expect(cached).toEqual(["/offline.html"]);
  });

  async function checkCatalogueViewport(page: Page) {
    const results = Array.from({ length: 20 }, (_, i) => ({
      albumId: randomUUID(), musicbrainzId: randomUUID(), artist: "Test artist",
      title: "Album " + (i + 1), firstReleaseDate: null, libraryItemId: null, status: null,
    }));
    await page.route("**/api/albums/catalogue", route => route.fulfill({ json: results }));
    const trigger = page.getByRole("button", { name: "Search by artist or album" });
    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "Search by artist or album" });
    const field = dialog.getByRole("searchbox");
    const submit = dialog.getByRole("button", { name: "Search", exact: true });
    await expect(field).toBeFocused();
    const viewport = page.viewportSize()!;
    if (viewport.width >= 768) {
      const box = await dialog.boundingBox();
      expect(box!.y + box!.height / 2).toBeCloseTo(viewport.height / 2, 0);
    }

    // Chrome can shrink and pan the visual viewport without a layout resize.
    async function visibleArea(height: number, top: number, event = "resize") {
      await page.evaluate(({ height, top, event }) => {
        const visual = window.visualViewport!;
        Object.defineProperties(visual, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: top },
        });
        visual.dispatchEvent(new Event(event));
      }, { height, top, event });
      for (const element of [dialog, field, submit]) {
        const box = await element.boundingBox();
        expect(box!.x).toBeGreaterThanOrEqual(12);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width - 12);
        expect(box!.y).toBeGreaterThanOrEqual(top + 12);
        expect(box!.y + box!.height).toBeLessThanOrEqual(top + height - 12);
      }
    }

    await visibleArea(340, 0);
    await field.fill("Album");
    await field.press("Enter");
    const last = dialog.getByText("Album 20", { exact: true });
    await expect(last).toBeAttached();
    await visibleArea(280, 32);
    await visibleArea(280, 84, "scroll");
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
    const end = await last.boundingBox();
    expect(end!.y + end!.height).toBeLessThanOrEqual(84 + 280 - 12);
    await visibleArea(280, 84);
    await visibleArea(viewport.height, 0);
    await expect(field).toHaveValue("Album");
    await page.keyboard.press("Escape");
    await expect(trigger).toBeFocused();
  }

  test("keyboard users can skip navigation and reach settings and sign-in", async ({
    page,
  }) => {
    await page.goto("/home");
    await page.keyboard.press("Tab");
    await expect(page.getByText("Skip to content")).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Choose shop" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Take photo" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Choose image" }),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    const search = page.getByRole("button", {
      name: "Search by artist or album", exact: true,
    });
    await expect(search).toBeFocused();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Search by artist or album" });
    await expect(dialog.getByRole("searchbox", { name: "Artist or album" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(search).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByText("View history")).toBeFocused();
    // Reuse this signed-in context without another request to the shared sign-in limiter.
    await test.step("catalogue search fits the visible viewport as the keyboard moves", async () => {
      const searchPage = await page.context().newPage();
      try {
        await searchPage.goto("/home");
        await checkCatalogueViewport(searchPage);
      } finally {
        await searchPage.close();
      }
    });
    const buffer = await sharp({
      create: { width: 48, height: 48, channels: 3, background: "blue" },
    }).png().toBuffer();
    await page.getByLabel("Gallery image").setInputFiles({
      name: "cover.png", mimeType: "image/png", buffer,
    });
    await expect.poll(() => hasDraft(page)).toBe(true);
    await page.getByRole("link", { name: "Profile" }).press("Enter");
    const email = page.getByText(/@example\.com/);
    await expect(email).toBeVisible();
    const settings = page.getByRole("link", { name: "Settings", exact: true });
    await settings.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Settings", exact: true }),
    ).toBeVisible();
    await expect(settings).toHaveCount(0);
    await expect(
      page.getByRole("heading", { name: "Providers" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Test", exact: true }),
    ).toHaveCount(0);
    await expect(email).toHaveCount(0);
    await expect(page.getByText("Email verified")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Sign out" })).toHaveCount(0);
    await page.getByRole("link", { name: "Profile" }).press("Enter");
    await page.getByRole("button", { name: "Sign out" }).press("Enter");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    expect(await hasDraft(page)).toBe(false);
    await page.goto("/settings");
    await expect(page).toHaveURL(/\/sign-in$/);
  });

  test("album details protect private data, preserve verified facts and recover from unavailable AI", async ({
    page,
  }) => {
    await page.goto("/albums/untrusted-id");
    await expect(
      page.getByRole("heading", { name: "Album details" }),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText("untrusted-id");
    const id = randomUUID();
    const group = randomUUID();
    const api = "/api/albums/" + id;
    const endpoint = api + "/insights";
    const headers = {
      origin: new URL(page.url()).origin,
      "Idempotency-Key": randomUUID(),
    };
    expect(
      (
        await page.request.patch(endpoint, {
          headers,
          data: { revision: randomUUID(), personal: null },
        })
      ).status(),
    ).toBe(404);
    expect(
      (
        await page.request.patch(endpoint, {
          headers,
          data: { userId: "other" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await page.request.patch(endpoint, {
          headers: { origin: "https://example.invalid" },
          data: {},
        })
      ).status(),
    ).toBe(403);
    expect((await page.request.get("/api/albums/bad")).status()).toBe(400);
    expect((await page.request.get(api)).status()).toBe(404);
    expect(
      (await page.request.post(endpoint, { headers, data: {} })).status(),
    ).toBe(404);
    expect(
      (
        await page.request.post(endpoint, {
          headers,
          data: { userId: "other" },
        })
      ).status(),
    ).toBe(400);
    expect(
      (
        await page.request.post(endpoint, {
          headers: { ...headers, origin: "https://example.invalid" },
          data: {},
        })
      ).status(),
    ).toBe(403);

    const { pool } = testAuth();
    try {
      const owner = (
        await (await page.request.get("/api/auth/get-session")).json()
      ).user.id;
      const url = "https://musicbrainz.org/release-group/" + group;
      await pool.query(
        `insert into albums (id, musicbrainz_release_group_id, title, artist_credit, metadata, provenance, fetched_at)
        values ($1,$2,'Day & Night','A/B','{}',$3,now())`,
        [id, group, { source: "musicbrainz", entity: "release-group", url }],
      );
      await pool.query(
        `insert into scans (user_id, album_id, status, scanned_at, idempotency_key)
        values ($1,$2,'completed',now(),$3)`,
        [owner, id, randomUUID()],
      );
      const response = await page.request.get(api);
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(await response.json()).toMatchObject({
        title: "Day & Night",
        insights: null,
      });
      const cover =
        "https://coverartarchive.org/release-group/" + group + "/front-500";
      await pool.query(
        `update albums set artwork_url=$2, artwork_source='cover-art-archive',
        artwork_status='available', artwork_checked_at=now() where id=$1`,
        [id, cover],
      );
      let requests = 0;
      await page.route(cover, (route) => {
        requests++;
        return route.fulfill({
          contentType: "image/svg+xml",
          body: '<svg xmlns="http://www.w3.org/2000/svg" width="50" height="50"><rect width="50" height="50"/></svg>',
        });
      });
      const insightKeys: string[] = [];
      page.on("request", (req) => {
        if (
          req.method() === "POST" &&
          new URL(req.url()).pathname === endpoint
        ) {
          insightKeys.push(req.headers()["idempotency-key"]);
        }
      });
      await page.goto("/albums/" + id);
      await expect(
        page.getByRole("heading", { name: "Day & Night" }),
      ).toBeVisible();
      const back = page.getByRole("link", { name: "Back to Home" });
      const addButton = page.getByRole("button", { name: "Add to Library" });
      await expect(back).toHaveAttribute("href", "/home");
      await expect(addButton).toBeInViewport();
      const desktop = page.viewportSize()!.width >= 768;
      const banner = page.getByRole("banner");
      for (const name of ["deeg", "Profile"]) {
        await expect(banner.getByRole("link", { name, exact: true })).toBeVisible({
          visible: desktop,
        });
      }
      await expect(addButton.getByText("Add")).toBeVisible({
        visible: desktop,
      });
      expect((await back.boundingBox())!.y).toBeCloseTo(
        (await addButton.boundingBox())!.y,
      );
      const nav = page.getByRole("navigation", { name: "Primary" });
      await expect(nav.getByRole("link", { name: "Discover" })).toBeInViewport();
      await expect(
        page.getByRole("link", { name: "Settings", exact: true }),
      ).toHaveCount(0);
      const art = page.getByRole("img", { name: "Day & Night album cover" });
      if (process.env.COVER_ART_ENABLED === "true") {
        await expect(art).toHaveAttribute("src", cover);
        await expect(art).toHaveAttribute("loading", "eager");
        await expect(art).toHaveAttribute("referrerpolicy", "no-referrer");
        await expect(art).toHaveJSProperty("naturalWidth", 50);
        await expect(
          page.getByRole("link", { name: /Cover Art Archive/ }),
        ).toBeVisible();
      } else {
        await expect(art).toHaveCount(0);
        expect(requests).toBe(0);
      }
      const related = api + "/related";
      expect((await page.request.get(related + "?userId=other")).status()).toBe(
        400,
      );
      expect((await page.request.get("/api/albums/bad/related")).status()).toBe(
        400,
      );
      expect(
        (
          await page.request.get("/api/albums/" + randomUUID() + "/related")
        ).status(),
      ).toBe(404);
      expect(await (await page.request.get(related)).json()).toEqual({
        items: [],
      });
      await expect(page.getByText(/No close matches yet/)).toBeVisible();
      await expect(page.locator('[data-slot="toast"]')).toHaveCount(0);
      await expect(page.getByText("First release · Unknown")).toBeVisible();
      await expect(
        page.getByRole("link", { name: "MusicBrainz" }),
      ).toHaveAttribute("href", url);
      const streams = page.getByRole("region", { name: "Find a stream" });
      const titleBoxOnLoad = (await page
        .getByRole("heading", { name: "Day & Night" })
        .boundingBox())!;
      const streamsBox = (await streams.boundingBox())!;
      if (desktop) {
        expect(streamsBox.x + streamsBox.width).toBeLessThan(titleBoxOnLoad.x);
      } else {
        expect(streamsBox.y).toBeGreaterThan(titleBoxOnLoad.y);
      }
      for (const platform of ["Spotify", "YouTube", "Bandcamp"]) {
        const link = streams.getByRole("link", { name: "Search " + platform });
        await expect(link.locator("svg").first()).toBeVisible();
        expect((await link.boundingBox())!.width).toBeCloseTo(streamsBox.width);
        await expect(link).toHaveAttribute("target", "_blank");
        await expect(link).toHaveAttribute("rel", "noopener noreferrer");
        await expect(link).toHaveAttribute(
          "href",
          /A%2FB%20Day%20%26%20Night$/,
        );
      }
      await expect(
        page.getByRole("button", { name: "Generate insights" }),
      ).toHaveCount(0);
      await expect(page.getByRole("status")).toContainText(
        "Your verified album is still saved",
      );
      expect(insightKeys).toEqual(["automatic"]);
      await pool.query(
        "insert into user_settings (user_id,preferred_provider,billing_mode) values ($1,'openai','byok')",
        [owner],
      );
      // Give both viewports enough content to reach the sticky header before editing.
      await pool.query(
        `insert into album_insights (user_id,album_id,summary,context,genres,moods,characteristics,provider,model,prompt_version)
        values ($1,$2,'A <strong>bright</strong> sound.',repeat('Warm harmonies and layered guitars. ', 30),
          '["soul"]','["dreamy"]','["Syncopated","Modal","Melodic","Lush","Rubato","legacy texture"]','openai','test-model','enrich_v1')`,
        [owner, id],
      );
      const prior = randomUUID();
      const mbid = randomUUID();
      const priorCover = `https://coverartarchive.org/release-group/${mbid}/front-500`;
      await page.route(priorCover, route => route.fulfill({ path: "public/sun-drift.webp" }));
      await pool.query(
        `insert into albums (id, musicbrainz_release_group_id, title, artist_credit, metadata, provenance, fetched_at,
          artwork_url, artwork_source, artwork_status, artwork_checked_at)
        values ($1,$2,'Earlier discovery','Example','{}',$3,now(),$4,'cover-art-archive','available',now())`,
        [
          prior,
          mbid,
          {
            source: "musicbrainz",
            entity: "release-group",
            url: "https://musicbrainz.org/release-group/" + mbid,
          },
          priorCover,
        ],
      );
      await pool.query(
        "insert into library_items (user_id,album_id) values ($1,$2)",
        [owner, prior],
      );
      await pool.query(
        `insert into album_insights (user_id,album_id,summary,genres,moods,provider,model,prompt_version)
        values ($1,$2,'Private content','["Soul"]','["Dreamy"]','openai','test-model','enrich_v1')`,
        [owner, prior],
      );
      await page.getByRole("button", { name: "Retry insights" }).click();
      await expect(
        page.getByText("A <strong>bright</strong> sound."),
      ).toBeVisible();
      const { insights: saved } = await (await page.request.get(api)).json();
      const catalog = await page.request.get("/api/tags?category=subgenres&q=shoe%20gaze");
      expect(catalog.headers()["cache-control"]).toContain("no-store");
      expect((await catalog.json()).items).toContainEqual({ id: expect.any(String), label: "shoegaze" });
      for (const genres of [["custom genre"], [saved.selections.moods[0].id], [randomUUID()]]) {
        const rejected = await page.request.patch(endpoint, {
          headers, data: { revision: saved.revision, changes: { summary: "Rejected", genres } },
        });
        expect(rejected.status()).toBe(400);
      }
      expect((await (await page.request.get(api)).json()).insights.revision).toBe(saved.revision);
      const connections = page.getByRole("region", {
        name: "Related discoveries",
      });
      await expect(connections.getByRole("link")).toHaveAttribute(
        "href",
        "/albums/" + prior,
      );
      if (process.env.COVER_ART_ENABLED === "true") {
        await expect(connections.locator("img")).toHaveAttribute("src", priorCover);
      } else {
        await expect(connections.locator("svg.lucide-disc-3")).toBeVisible();
      }
      const tags = connections.getByRole("list", { name: "Shared tags" });
      await expect(tags.getByRole("listitem")).toHaveText([
        "genre: soul",
        "mood: Dreamy",
      ]);
      await expect(connections.locator("time")).toHaveText("Saved just now");
      const matches = await page.request.get(related);
      expect(matches.headers()["cache-control"]).toContain("no-store");
      expect(await matches.json()).toMatchObject({
        items: [{
          albumId: prior, scannedAt: null,
          artworkUrl: process.env.COVER_ART_ENABLED === "true" ? priorCover : null,
        }],
      });
      expect(await matches.text()).not.toMatch(/score|Private content|%/);
      if (process.env.COVER_ART_ENABLED === "true") {
        await page.route(cover, (route) => route.fulfill({ status: 404 }));
      }
      await page.reload();
      await expect(
        page.getByRole("heading", { name: "About the sound" }),
      ).toBeVisible();
      expect(insightKeys).toEqual([
        "automatic",
        expect.stringMatching(/^[a-f0-9-]{36}$/),
      ]);
      await expect(page.locator("dd").getByText("soul", { exact: true })).toBeVisible();
      await expect(page.getByText("Instrumentation")).toHaveCount(0);
      await expect(art).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText(
        /test-model|enrich_v1/,
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await expect(connections.getByRole("link")).toBeVisible();
      const edit = page.getByRole("button", { name: "Edit", exact: true });
      const heading = page.getByRole("heading", { name: "About the sound" });
      const mobile = page.viewportSize()!.width < 768;
      const titlePosition = () =>
        heading.evaluate((title) => {
          const range = document.createRange();
          range.selectNodeContents(title.lastChild!);
          const { x, y } = range.getBoundingClientRect();
          return { x, y };
        });
      await expect(page.getByText(/All saved tags|legacy texture/)).toHaveCount(0);
      // A reload can restore the sticky heading at the top of the viewport.
      await page.evaluate(() => window.scrollTo(0, 0));
      await heading.evaluate((title) =>
        title.scrollIntoView({ block: "center" }),
      );
      const titleBox = (await heading.boundingBox())!;
      const editBox = (await edit.boundingBox())!;
      expect(editBox.x).toBeGreaterThan(titleBox.x + titleBox.width);
      expect(editBox.y + editBox.height / 2).toBeCloseTo(
        titleBox.y + titleBox.height / 2,
        0,
      );
      await expect(page.getByText(/AI interpretation/i)).toHaveCount(0);
      await expect(page.getByTitle(/AI interpretation/i)).toHaveCount(0);
      await expect(page.locator("dt").filter({ hasText: /^Genre/ })).toHaveText("Genre");
      const normalPosition = await titlePosition();
      await expect(page.getByText("Subgenres", { exact: true })).toHaveCount(0);
      expect(normalPosition.y).toBeGreaterThan(100);
      await edit.click();
      await expect(page.getByLabel("Summary")).toBeVisible();
      expect(await titlePosition()).toEqual(normalPosition);
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(edit).toBeVisible();
      expect(await titlePosition()).toEqual(normalPosition);

      await heading.evaluate((title) =>
        window.scrollBy(0, title.getBoundingClientRect().top + 40),
      );
      const beforeEdit = (await heading.boundingBox())!;
      const pinnedPosition = await titlePosition();
      expect(beforeEdit.y).toBeLessThan(30);
      await edit.click();
      await expect(page.getByLabel("Summary")).toBeVisible();
      expect(await heading.boundingBox()).toEqual(beforeEdit);
      expect(await titlePosition()).toEqual(pinnedPosition);
      await page.getByLabel("Summary").fill("Unsaved");
      await page
        .getByLabel("Search Moods")
        .evaluate((input) => input.scrollIntoView({ block: "center" }));
      await expect(heading).toBeInViewport({ ratio: 1 });
      const stickyTitle = (await heading.boundingBox())!;
      expect(stickyTitle).toEqual(beforeEdit);
      expect(await titlePosition()).toEqual(pinnedPosition);
      for (const name of ["Save changes", "Cancel"]) {
        const action = page.getByRole("button", { name, exact: true });
        await expect(action).toBeInViewport({ ratio: 1 });
        const actionBox = (await action.boundingBox())!;
        expect(actionBox.y >= stickyTitle.y + stickyTitle.height).toBe(mobile);
        expect(actionBox.y).toBeLessThan(mobile ? 60 : 30);
      }
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(
        page.getByText("A <strong>bright</strong> sound."),
      ).toBeVisible();
      await edit.click();
      await page.getByLabel("Summary").fill("Prose only");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.getByText("Prose only", { exact: true })).toBeVisible();
      const prose = (await (await page.request.get(api)).json()).insights;
      expect(prose.savedTags).toEqual(saved.savedTags);
      expect(prose.selections).toEqual(saved.selections);
      await expect(connections.getByRole("link")).toBeVisible();
      if (mobile) await edit.tap();
      else await edit.click();
      await page.getByLabel("Summary").fill("My summary");
      await page
        .getByRole("textbox", { name: "Context", exact: true })
        .fill("Personal context");
      const removeSoul = page.getByRole("button", {
        name: "Remove soul from Genres",
      });
      await expect(removeSoul.locator("svg")).toBeVisible();
      const capitalization = await removeSoul
        .locator("span")
        .evaluate(
          (label) => getComputedStyle(label, "::first-letter").textTransform,
        );
      expect(capitalization).toBe("uppercase");
      await removeSoul.click();
      await expect(removeSoul).toHaveCount(0);
      const genreInput = page.getByRole("combobox", { name: "Search Genres", exact: true });
      await genreInput.click();
      await expect(page.getByRole("option")).toHaveCount(20);
      await page.getByRole("button", { name: "Load more", exact: true }).click();
      await expect(page.getByRole("option")).toHaveCount(40);
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.evaluate(() => navigator.clipboard.writeText("not an approved tag"));
      await genreInput.press("ControlOrMeta+v");
      await expect(genreInput).toHaveValue("not an approved tag");
      await expect(page.getByText("No more matches. Try another search.")).toBeVisible();
      await genreInput.press("Enter");
      await expect(page.getByLabel("Summary")).toHaveValue("My summary");
      await genreInput.fill("shoe gaze");
      await expect(page.getByRole("option", { name: "shoegaze", exact: true })).toBeVisible();
      await genreInput.press("ArrowDown");
      await genreInput.press("Enter");
      await expect(page.getByRole("button", { name: "Remove shoegaze from Genres" })).toBeVisible();
      const choose = async (group: string, query: string, label: string) => {
        await page.getByRole("combobox", { name: "Search " + group, exact: true }).fill(query);
        const option = page.getByRole("option", { name: label, exact: true });
        if (mobile) await option.tap();
        else await option.click();
      };
      await choose("Subgenres", "noise pop", "noise pop");
      await choose("Instrumentation", "synth", "Synthesizer");
      for (const mood of ["Warm", "Joyful", "Tense", "Playful"]) await choose("Moods", mood, mood);
      await expect(page.getByText("Remove a tag to choose another.")).toBeVisible();
      await expect(page.getByRole("combobox", { name: "Search Moods" })).toHaveCount(0);
      await genreInput.fill("unselected private text");
      await genreInput.blur();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page.locator('[data-slot="toast"]')).toHaveText(
        "Changes saved.",
      );
      await expect(
        page.getByRole("heading", { name: "About the sound" }),
      ).toBeVisible();
      await expect(connections).toContainText("No close matches yet");
      await page.reload();
      await expect(page.getByText(/All saved tags|legacy texture/)).toHaveCount(0);
      await edit.click();
      await expect(page.getByText(/Saved musical characteristics · .*legacy texture/)).toBeVisible();
      await page.getByRole("button", { name: "Cancel", exact: true }).click();
      await expect(page.getByText("unselected private text")).toHaveCount(0);
      await expect(page.locator("dl > div").filter({ has: page.locator("dd") }).filter({ hasText: "Syncopated" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
      if (mobile) await page.getByRole("button", { name: "Expand Moods" }).tap();
      await expect(page.getByText("Playful", { exact: true })).toBeVisible();
      for (const [label, tag] of [
        ["Genre", "shoegaze"],
        ["Subgenres", "noise pop"],
      ]) {
        const group = page.locator("dl > div").filter({
          has: page.getByText(label, { exact: true }),
        });
        await expect(group.locator("dt")).not.toHaveClass(/sr-only/);
        await expect(group.locator("dd")).toHaveText(tag);
      }
      for (const text of [
        "My summary",
        "Personal context",
        "shoegaze",
        "Synthesizer",
      ]) {
        await expect(page.getByText(text, { exact: true })).toBeVisible();
      }
      await expect(page.getByText(/AI interpretation/i)).toHaveCount(0);
      const original = page.getByText("A <strong>bright</strong> sound.");
      await expect(original).toHaveCount(0);
      const restore = page.getByRole("button", {
        name: "Restore original insights",
        exact: true,
      });
      await restore.click();
      const confirmation = page.getByRole("alertdialog", {
        name: "Restore original insights?",
      });
      await confirmation.getByRole("button", { name: "Cancel" }).click();
      await expect(page.getByText("Personal context")).toBeVisible();
      await restore.click();
      await confirmation
        .getByRole("button", { name: "Restore original" })
        .click();
      await expect(
        page.getByRole("heading", { name: "About the sound" }),
      ).toBeVisible();
      await expect(original).toBeVisible();
      await expect(restore).toHaveCount(0);
      await expect(page.getByText("Personal context")).toHaveCount(0);
      await expect(page.locator('[data-slot="toast"]')).toHaveText(
        "Original insights restored.",
      );
      await expect(connections.getByRole("link")).toBeVisible();
      await connections.getByRole("link").click();
      await expect(
        page.getByRole("heading", { name: "Earlier discovery" }),
      ).toBeVisible();
      await expect(connections.locator("time")).toHaveText("Discovered just now");
      const genre = randomUUID();
      await pool.query(
        `insert into tags (category,name,vocabulary_key,vocabulary_label,provenance,active)
         values ('genres',$1,$2,'test genre','musicbrainz',true)`,
        [genre, genre],
      );
      await pool.query(
        "insert into album_genres(album_id,genre_id,support,fetched_at) values ($1,$2,3,now())",
        [id, genre],
      );
      await page.goto("/albums/" + id);
      await expect(page.getByText("test genre", { exact: true })).toBeVisible();
      await expect(page.locator("dt").filter({ hasText: "Genre" })).toHaveText("Genre");
      const credit = page.getByRole("link", { name: "MusicBrainz community" });
      await expect(credit).toBeHidden();
      await page.getByText("Sources", { exact: true }).click();
      await expect(credit).toBeVisible();
      await expect(credit).toHaveAttribute("href", url);
      await expect(page.getByRole("link", { name: "CC BY-NC-SA 3.0" })).toBeVisible();
      await expect(page.getByText("Original AI genres")).toHaveCount(0);
      await expect(page.getByText("Genres · soul", { exact: true })).toHaveCount(0);
      await page.goto("/albums/" + prior);
      await pool.query("delete from scans where user_id=$1 and album_id=$2", [
        owner,
        id,
      ]);
      await page.reload();
      await expect(connections).toContainText("No close matches yet");
      await page.goto("/albums/" + id);
      await expect(page.getByText(/This album isn’t available/)).toBeVisible();
      await expect(art).toHaveCount(0);
      expect(
        (await pool.query("select id from ai_usage where user_id=$1", [owner]))
          .rowCount,
      ).toBe(0);
    } finally {
      await pool.end();
    }
    await test.step("Library-only albums show sourced credits and connections without insights", async () => {
      await page.goto("/home");
      const { pool } = testAuth();
      const [current, other] = [randomUUID(), randomUUID()];
      const people = [randomUUID(), randomUUID()];
      const workId = randomUUID();
      const role = "59054b12-01ac-43ee-a618-285fd397e461";
      const origin = new URL(page.url()).origin;
      try {
        const owner = (await (await page.request.get("/api/auth/get-session")).json()).user.id;
        const path = "/api/albums/" + current + "/credits";
        expect((await page.request.post(path, { headers: { origin }, data: {} })).status()).toBe(404);
        expect((await page.request.post(path, { headers: { origin }, data: { userId: owner } })).status()).toBe(400);
        expect((await page.request.post(path, { headers: { origin: "https://example.invalid" }, data: {} })).status()).toBe(403);
        for (const id of [current, other]) {
          const group = randomUUID();
          const releaseId = randomUUID();
          const recordingId = randomUUID();
          const title = id === current ? "First record" : "Second record";
          const credits = people.map((artistId, i) => ({ artistId, name: i ? "Sam Lee" : "Vic Park",
            role: "performer", instrument: "bass", instrumentId: randomUUID(), roleId: role }));
          await pool.query(`insert into albums (id,musicbrainz_release_group_id,title,artist_credit,metadata,provenance,fetched_at)
            values ($1,$2,$3,'Fixture','{}',$4,now())`, [id, group, title, { source: "musicbrainz", entity: "release-group",
              url: "https://musicbrainz.org/release-group/" + group }]);
          await pool.query("insert into library_items (user_id,album_id) values ($1,$2)", [owner, id]);
          await pool.query(`insert into album_metadata_snapshots
            (album_id,group_id,release_id,generation,version,status,projection,attempted_at,fetched_at,retry_at)
            values ($1,$2,$3,$4,1,'complete',$5,now(),now(),now()+interval '1 day')`,
            [id, group, releaseId, randomUUID(), { title, date: "1980", releaseId, credits: [], compilation: false,
              artists: [randomUUID()], tracks: [{ disc: 1, position: 1, recordingId, title: "Opening", credits,
                works: [{ workId, title: "Opening" }] }] }]);
          await pool.query("insert into album_works (album_id,recording_id,work_id,title) values ($1,$2,$3,'Opening')",
            [id, recordingId, workId]);
          for (const c of credits) await pool.query(`insert into album_credits
            (album_id,scope,source_id,artist_id,name,role_id,position) values ($1,'recording',$2,$3,$4,$5,0)`,
            [id, recordingId, c.artistId, c.name, role]);
        }
        await page.goto("/albums/" + current);
        await page.getByText("Tracklist and credits (1)").click();
        const albumCredits = page.getByRole("region", { name: "Album credits" });
        await expect(albumCredits.getByRole("link")).toHaveCount(1);
        await expect(albumCredits.getByRole("link")).toHaveAccessibleName(/MusicBrainz reference release/);
        await expect(albumCredits.getByText("1.1 · Opening")).toBeVisible();
        await expect(page.getByText("Both include a version of “Opening”.")).toBeVisible();
        await expect(page.getByText(/Sam Lee · bass/)).toBeVisible();
        await expect(page.getByText("Sam Lee performs on both releases.")).toBeVisible();
        await expect(page.getByRole("link", { name: "This album", exact: true })).toHaveAttribute("href", /^https:\/\/musicbrainz.org\/release\//);
        await page.reload();
        await expect(page.getByText("Vic Park performs on both releases.")).toBeVisible();
      } finally {
        await pool.end();
      }
    });
  });
});

test("auth endpoints reject foreign POST origins and unsupported actions", async ({
  request,
}) => {
  const response = await request.post("/api/auth/sign-in/social", {
    headers: { origin: "https://example.invalid" },
    data: { provider: "google" },
  });
  expect(response.status()).toBe(403);
  expect((await request.get("/api/auth/list-sessions")).status()).toBe(404);
});

test("signup and recovery forms work with captured verification and reset mail", async ({
  page,
}) => {
  const { pool, auth, inbox } = testAuth();
  const email = randomUUID() + "@example.com";
  try {
    // Use the same Better Auth instance configuration with an in-memory sender
    // for the two mail-producing requests. Links go to the production build.
    await page.route(
      /\/api\/auth\/(sign-up\/email|request-password-reset)$/,
      async (route) => {
        const req = route.request();
        const response = await auth.handler(
          new Request(req.url(), {
            method: "POST",
            headers: {
              "content-type": "application/json",
              origin: new URL(req.url()).origin,
            },
            body: req.postData(),
          }),
        );
        await route.fulfill({
          status: response.status,
          contentType: "application/json",
          body: await response.text(),
        });
      },
    );
    await page.goto("/sign-in");
    await page.getByText("Create account").click();
    await page.getByLabel("Name").fill("Test");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(randomUUID());
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("status")).toContainText("verification link");
    await page.goto(inbox.get(email)!);
    await expect(page.getByRole("status")).toContainText("Email verified");
    inbox.clear();
    await page.getByText("Forgot password?").click();
    await page.getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send reset link" }).click();
    await expect(page.getByRole("status")).toContainText("check your inbox");
    await page.goto(inbox.get(email)!);
    await page.getByLabel("Password").fill(randomUUID());
    await page.getByRole("button", { name: "Reset password" }).click();
    await expect(page.getByRole("status")).toContainText("Password updated");
    await expect(page).toHaveURL(/\/sign-in$/);
  } finally {
    await pool.end();
  }
});

test("AI endpoints require authentication", async ({ request }) => {
  for (const [method, path] of [
    ["GET", "providers"],
    ["GET", "settings"],
    ["PATCH", "settings"],
    ["GET", "usage"],
    ["DELETE", "providers/credentials/openai"],
    ["POST", "providers/credentials"],
  ]) {
    const response = await request.fetch("/api/" + path, { method });
    expect(response.status()).toBe(401);
    expect((await response.json()).error.code).toBe("UNAUTHORIZED");
  }
});

test("album reads and enrichment require a verified account", async ({
  request,
}) => {
  const api = "/api/albums/" + randomUUID();
  expect((await request.get(api)).status()).toBe(401);
  expect((await request.get(api + "/related")).status()).toBe(401);
  expect((await request.post(api + "/credits")).status()).toBe(401);
  expect((await request.post(api + "/insights")).status()).toBe(401);
  expect((await request.patch(api + "/insights")).status()).toBe(401);
  expect((await request.get("/api/tags")).status()).toBe(401);
});

test("anonymous users cannot search metadata", async ({ request }) => {
  const response = await request.get("/api/albums/search?q=test");
  expect(response.status()).toBe(401);
  expect((await response.json()).error.code).toBe("UNAUTHORIZED");
});

test("scan endpoints reject anonymous requests before parsing any input", async ({
  request,
}) => {
  const path = "/api/scans/" + randomUUID();
  for (const [method, url] of [
    ["POST", "/api/scans"],
    ["POST", "/api/scans/recover"],
    ["GET", path],
    ["POST", path + "/confirm"],
    ["POST", path + "/retry"],
  ]) {
    const response = await request.fetch(url, { method });
    expect(response.status()).toBe(401);
    expect(response.headers()["cache-control"]).toContain("no-store");
  }
});
