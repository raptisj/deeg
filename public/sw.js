// Bump the version whenever the static shell changes. No runtime cache writes.
const prefix = "deeg-offline-";
const version = prefix + "v4";
const shell = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const response = await fetch(shell, { credentials: "omit", cache: "no-store", redirect: "error" });
    if (response.status !== 200 || !response.headers.get("content-type")?.startsWith("text/html") ||
        response.headers.get("x-deeg-shell") !== "public") {
      throw new Error("Offline shell unavailable");
    }
    const cache = await caches.open(version);
    await cache.put(shell, response);
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((key) => key.startsWith(prefix) && key !== version)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin ||
      !/^\/(?:home|discover|history|library|bookmarks|profile|settings|sign-in|albums\/[a-f0-9-]{36})?$/i.test(url.pathname)) return;

  // Preserve all HTTP responses (including redirects and errors). Only network failure gets the shell.
  event.respondWith(fetch(request).catch(async () =>
    (await caches.match(shell, { cacheName: version })) ?? Response.error()));
});
