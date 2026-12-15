import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { createQueryClient, invalidateLibrary, libraryQuery, relatedQuery } from "../src/lib/queries";
import { removeEntry, request } from "../src/lib/api";
import { scanView } from "../src/lib/scans";

afterEach(() => {
  onlineManager.setOnline(true);
  vi.unstubAllGlobals();
});

test("infinite lists keep search, collection and recent results separate and use the server cursor", async () => {
  const client = createQueryClient();
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: "a+b" }))
    .mockResolvedValueOnce(Response.json({ items: [], nextCursor: null }));
  vi.stubGlobal("fetch", fetch);
  const options = libraryQuery("scans", "A & B", false);
  const data = await client.fetchInfiniteQuery({ ...options, pages: 2 });
  expect(data.pageParams).toEqual([null, "a+b"]);
  expect(fetch.mock.calls[1][0]).toBe("/api/scans?q=A+%26+B&cursor=a%2Bb");
  expect(fetch.mock.calls[0][1]).toMatchObject({ cache: "no-store", mode: "same-origin", signal: expect.any(AbortSignal) });
  for (const other of [libraryQuery("bookmarks", "A & B", false), libraryQuery("scans", "A & B", true),
    libraryQuery("scans", "other", false)]) {
    expect(client.getQueryData(other.queryKey)).toBeUndefined();
  }
  expect(createQueryClient().getQueryData(options.queryKey)).toBeUndefined();
  client.clear();
});

test("writes invalidate all affected list variants and related albums only", async () => {
  const client = createQueryClient();
  const keys = [libraryQuery("scans", "", true).queryKey, libraryQuery("scans", "term", false).queryKey,
    relatedQuery(randomUUID()).queryKey, libraryQuery("bookmarks", "", false).queryKey];
  for (const key of keys) client.setQueryData([...key], []);
  await invalidateLibrary(client, "scans");
  expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([true, true, true, false]);
  client.clear();
});

test("duplicate reads share a request and cancellation aborts the HTTP operation", async () => {
  const client = createQueryClient();
  const fetch = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
    init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  }));
  vi.stubGlobal("fetch", fetch);
  const options = relatedQuery(randomUUID());
  const reads = Promise.allSettled([client.fetchQuery(options), client.fetchQuery(options)]);
  expect(fetch).toHaveBeenCalledTimes(1);
  await client.cancelQueries({ queryKey: options.queryKey });
  expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
  expect((await reads).every((result) => result.status === "rejected")).toBe(true);
  client.clear();
});

test("failed offline mutations do not pause, retry or replay on reconnect", async () => {
  const client = createQueryClient();
  client.mount();
  try {
    onlineManager.setOnline(false);
    const mutationFn = vi.fn().mockRejectedValue(new Error("offline"));
    const observer = new MutationObserver(client, { mutationFn });
    await expect(observer.mutate(undefined)).rejects.toThrow("offline");
    expect(observer.getCurrentResult().isPaused).toBe(false);
    onlineManager.setOnline(true);
    await client.resumePausedMutations();
    expect(mutationFn).toHaveBeenCalledTimes(1);
  } finally {
    client.unmount();
    client.clear();
  }
});

test("non-success scan responses retain recoverable state and reject malformed payloads", async () => {
  const error = { code: "AI_TIMEOUT", message: "Timed out", retryable: true };
  const failed = { id: randomUUID(), revision: randomUUID(), albumId: null, status: "failed",
    candidates: [], verified: null, retry: "image", error };
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(failed, { status: 504 }))
    .mockResolvedValueOnce(Response.json({ error }, { status: 504 }))
    .mockResolvedValueOnce(Response.json({ wrong: true })));
  await expect(request("/api/scans", scanView, {}, true)).resolves.toEqual(failed);
  await expect(request("/api/scans", scanView, {}, true)).rejects.toMatchObject({ code: "AI_TIMEOUT" });
  await expect(request("/api/scans", scanView)).rejects.toThrow("Unexpected API response");
});

test("deletion accepts a missing record but preserves authorization errors", async () => {
  const failure = (status: number, code: string) => Response.json({
    error: { code, message: "Cannot delete", retryable: false },
  }, { status });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 204 }))
    .mockResolvedValueOnce(failure(404, "NOT_FOUND")).mockResolvedValueOnce(failure(401, "UNAUTHORIZED")));
  await expect(removeEntry("/api/bookmarks/one")).resolves.toBeUndefined();
  await expect(removeEntry("/api/bookmarks/two")).resolves.toBeUndefined();
  await expect(removeEntry("/api/bookmarks/three")).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});
