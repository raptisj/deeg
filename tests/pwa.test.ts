import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { expect, test, vi } from "vitest";

// Run the actual public worker with isolated Cache Storage and network boundaries.
function worker() {
  const handlers = new Map<string, (event: unknown) => void>();
  const fetch = vi.fn<typeof globalThis.fetch>();
  const put = vi.fn();
  const claim = vi.fn();
  const caches = {
    open: vi.fn(async () => ({ put })),
    keys: vi.fn(async () => ["deeg-offline-v0", "deeg-offline-v1", "other-app"]),
    delete: vi.fn(), match: vi.fn(),
  };
  const origin = "https://example.test";
  runInNewContext(readFileSync("public/sw.js", "utf8"), {
    self: { addEventListener: handlers.set.bind(handlers), location: { origin }, clients: { claim } },
    caches, fetch, Response, URL,
  });
  const lifecycle = (name: string) => {
    const waitUntil = vi.fn();
    handlers.get(name)!({ waitUntil });
    return waitUntil.mock.calls[0][0] as Promise<void>;
  };
  const request = (path: string, method = "GET", mode = "navigate") => {
    const respondWith = vi.fn();
    handlers.get("fetch")!({ request: { url: new URL(path, origin).href, mode, method }, respondWith });
    return respondWith.mock.calls[0]?.[0] as Promise<Response> | undefined;
  };
  return { fetch, put, caches, claim, lifecycle, request };
}

test("installation accepts only the explicitly marked public HTML shell without credentials", async () => {
  const sw = worker();
  for (const response of [
    new Response("unmarked", { headers: { "content-type": "text/html" } }),
    new Response("error", { status: 503, headers: { "content-type": "text/html", "x-deeg-shell": "public" } }),
    Response.json({}, { headers: { "x-deeg-shell": "public" } }),
  ]) {
    sw.fetch.mockResolvedValueOnce(response);
    await expect(sw.lifecycle("install")).rejects.toThrow("Offline shell unavailable");
  }
  expect(sw.put).not.toHaveBeenCalled();
  const shell = new Response("offline", { headers: { "content-type": "text/html", "x-deeg-shell": "public" } });
  sw.fetch.mockResolvedValueOnce(shell);
  await sw.lifecycle("install");
  expect(sw.fetch).toHaveBeenLastCalledWith("/offline.html", { credentials: "omit", cache: "no-store", redirect: "error" });
  expect(sw.put).toHaveBeenCalledExactlyOnceWith("/offline.html", shell);
});

test("activation removes only obsolete deeg shells", async () => {
  const sw = worker();
  await sw.lifecycle("activate");
  expect(sw.caches.delete).toHaveBeenCalledExactlyOnceWith("deeg-offline-v0");
  expect(sw.claim).toHaveBeenCalledOnce();
});

test("the worker ignores APIs, mutations, other origins and non-document fetches", () => {
  const sw = worker();
  for (const path of ["/api/auth/callback/google", "/api/scans", "/api/usage", "/api/bookmarks",
    "/api/albums/search", "/_next/static/file.js", "https://other.example/discover"]) {
    expect(sw.request(path)).toBeUndefined();
  }
  expect(sw.request("/discover", "POST")).toBeUndefined();
  expect(sw.request("/history?_rsc=test", "GET", "cors")).toBeUndefined();
  expect(sw.fetch).not.toHaveBeenCalled();
  expect(sw.caches.match).not.toHaveBeenCalled();
});

test("online navigations preserve HTTP errors and never populate Cache Storage", async () => {
  const sw = worker();
  for (const status of [200, 401, 403, 404, 500]) {
    const response = new Response("network", { status });
    sw.fetch.mockResolvedValueOnce(response);
    expect(await sw.request("/settings")).toBe(response);
  }
  expect(sw.caches.match).not.toHaveBeenCalled();
  sw.fetch.mockRejectedValueOnce(new Error("offline"));
  const shell = new Response("offline");
  sw.caches.match.mockResolvedValueOnce(shell);
  expect(await sw.request("/albums/12345678-1234-4123-a123-123456789012")).toBe(shell);
  expect(sw.caches.match).toHaveBeenCalledExactlyOnceWith("/offline.html", { cacheName: "deeg-offline-v1" });
  expect(sw.put).not.toHaveBeenCalled();
});
