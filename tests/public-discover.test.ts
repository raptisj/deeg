import { afterEach, expect, test, vi } from "vitest";
import { publicDiscover } from "../src/server/services/public-discover";

const ip = "192.0.2.1";
const directory = { page: "directory" };
function fixture() {
  const repo = {
    catalogue: vi.fn(async () => ({ items: [], next: null })),
    directory: vi.fn(async () => []),
    shop: vi.fn(async () => null),
    album: vi.fn(async () => null),
  };
  return { repo, service: publicDiscover(repo, 2) };
}

afterEach(() => { vi.useRealTimers(); });

test("ten refreshes per second share one budget across query strings and recover", async () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  const { service, repo } = fixture();
  for (let i = 0; i < 600; i++) {
    await service.read(ip, { ...directory, query: i });
    vi.advanceTimersByTime(100);
  }
  expect(service.stats()).toEqual({ active: 0, loads: 2, hits: 67, throttled: 531, unavailable: 0 });
  expect(repo.directory).toHaveBeenCalledTimes(2);
  expect((await service.read(ip, { page: "shop", slug: "unknown" })).status).toBe(404);
  expect(await service.read(ip, { page: "album", group: "invalid" })).toEqual({
    status: 429, headers: { "Retry-After": "1", "Cache-Control": "no-store" },
  });
  vi.advanceTimersByTime(10000);
  expect((await service.read(ip, directory)).status).toBe(200);
});

test("cold reads coalesce across visitors and excess misses shed load before querying", async () => {
  const { service, repo } = fixture();
  const first = service.read(ip, directory);
  const shared = service.read("192.0.2.2", directory);
  const second = service.read(ip, { page: "shop", slug: "one" });
  expect((await service.read("192.0.2.3", { page: "shop", slug: "two" })).status).toBe(503);
  await Promise.all([first, shared, second]);
  expect(repo.directory).toHaveBeenCalledTimes(1);
  expect(repo.shop).toHaveBeenCalledTimes(1);
  expect(service.stats().active).toBe(0);
  service.invalidate();
  expect((await service.read(ip, directory)).status).toBe(200);
  expect(repo.directory).toHaveBeenCalledTimes(2);
});

test("invalid inputs and failed reads cannot bypass limits or poison the cache", async () => {
  const { repo, service } = fixture();
  expect((await service.read("", directory)).status).toBe(503);
  expect((await service.read(ip, { page: "album", group: "bad" })).status).toBe(404);
  expect(repo.album).not.toHaveBeenCalled();
  repo.directory.mockRejectedValueOnce(new Error("internal"));
  expect((await service.read(ip, directory)).status).toBe(503);
  expect((await service.read(ip, directory)).status).toBe(200);
  expect(repo.directory).toHaveBeenCalledTimes(2);
});

test("sign-in returns only to a validated local shop slug", async () => {
  const { shopReturn } = await import("../src/lib/shops");
  expect(shopReturn("sound-room")).toBe("/discover/shops/sound-room");
  for (const value of ["https://example.com", "//example.com", "../home", "shop?status=want", null]) {
    expect(shopReturn(value)).toBe("/home");
  }
});

test("album names can change without losing the stable group or colliding with other groups", async () => {
  const { albumGroup, albumSlug } = await import("../src/lib/public-album");
  const musicbrainzId = crypto.randomUUID();
  const album = { artist: "Björk", title: "Debut", musicbrainzId };
  expect(albumSlug(album)).toBe("bjork-debut-" + musicbrainzId);
  expect(albumSlug({ ...album, musicbrainzId: crypto.randomUUID() })).not.toBe(albumSlug(album));
  for (const title of ["Changed title", "東京", "a".repeat(500), "☀"]) {
    expect(albumGroup(albumSlug({ ...album, title }))).toBe(musicbrainzId);
  }
  expect(albumGroup(musicbrainzId)).toBe(musicbrainzId);
  expect(albumGroup("../" + musicbrainzId)).toBeUndefined();
  expect(albumGroup("invalid")).toBeUndefined();
});

test("catalogue cache isolates searches and cursors and rejects malformed inputs", async () => {
  const { service, repo } = fixture();
  const request = { page: "catalogue", query: "Debut" };
  await service.read(ip, request);
  await service.read(ip, { ...request, query: " Debut " });
  await service.read(ip, { ...request, after: crypto.randomUUID() });
  await service.read(ip, { ...request, query: "Other" });
  expect((await service.read(ip, { ...request, after: "bad" })).status).toBe(404);
  expect(repo.catalogue).toHaveBeenCalledTimes(3);
  expect(repo.album).not.toHaveBeenCalled();
});
