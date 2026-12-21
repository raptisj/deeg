import { expect, test } from "@playwright/test";
import sharp from "sharp";

test("the browser discovers the standalone manifest, icons and root worker", async ({ page, context, baseURL }) => {
  await page.goto("/sign-in");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", "/icons/record-180.png");
  const manifest = await page.request.get("/manifest.webmanifest");
  expect(manifest.headers()["content-type"]).toContain("application/manifest+json");
  expect(await manifest.json()).toMatchObject({
    id: "/", name: "deeg", short_name: "deeg", display: "standalone", start_url: "/home", scope: "/",
    icons: expect.arrayContaining([
      { src: "/icons/record-192.png", type: "image/png", sizes: "192x192", purpose: "any" },
      { src: "/icons/record-512.png", type: "image/png", sizes: "512x512", purpose: "any" },
      { src: "/icons/record-512.png", type: "image/png", sizes: "512x512", purpose: "maskable" },
    ]),
  });
  for (const size of [180, 192, 512]) {
    const icon = await page.request.get("/icons/record-" + size + ".png");
    expect(await sharp(await icon.body()).metadata()).toMatchObject({ format: "png", width: size, height: size, hasAlpha: false });
  }
  const worker = await page.request.get("/sw.js");
  expect(worker.headers()["cache-control"]).toContain("no-cache");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  expect(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)).toBe(baseURL + "/");
  const browser = await context.newCDPSession(page);
  const { installabilityErrors } = await browser.send("Page.getInstallabilityErrors");
  expect(installabilityErrors).toEqual([]);
});

test("offline navigation shows a public shell, API calls fail and reconnect restores sign-in", async ({ page, context }) => {
  await page.goto("/sign-in");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await context.setOffline(true);
  try {
    await expect(page.getByText(/You’re offline. Reconnect/)).toBeVisible();
    for (const path of ["/home", "/discover", "/history", "/settings", "/profile", "/library"]) {
      const response = await page.goto(path);
      expect(response?.fromServiceWorker()).toBe(true);
      await expect(page.getByRole("heading", { name: "You’re offline" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    const blocked = await page.evaluate(async () => Promise.all([
      fetch("/api/scans"), fetch("/api/scans", { method: "POST", body: "test" }), fetch("/api/auth/get-session"),
    ].map((request) => request.then(() => false, () => true))));
    expect(blocked).toEqual([true, true, true]);
  } finally {
    await context.setOffline(false);
  }
  await page.getByRole("link", { name: "Try again" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("visitors can install from the landing page or get manual steps without signing in", async ({ page }) => {
  await page.goto("/");
  const install = page.getByRole("button", { name: "Install deeg" });
  const steps = page.getByRole("alertdialog", { name: "Install deeg" });
  await expect(install).toBeVisible();

  const offer = (fail: boolean) => page.evaluate((fail) => {
    const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), {
      async prompt() {
        document.body.dataset.prompted = "yes";
        if (fail) throw new Error("Prompt unavailable");
        return { outcome: "dismissed" };
      },
    });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }, fail);

  expect(await offer(false)).toBe(true);
  await install.click();
  await expect(page.locator("body")).toHaveAttribute("data-prompted", "yes");
  await expect(steps).toBeHidden();
  await install.click();
  await expect(steps).toContainText("Add to Home Screen");
  await steps.getByRole("button", { name: "Close" }).click();
  await expect(install).toBeFocused();

  expect(await offer(true)).toBe(true);
  await install.click();
  await expect(steps).toBeVisible();
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.dispatchEvent(new Event("appinstalled")));
  await expect(install).toBeHidden();

  await page.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
  await page.reload();
  await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(install).toBeHidden();
});
