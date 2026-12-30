import { afterEach, expect, test, vi } from "vitest";
import { publicDiscover } from "../src/server/services/public-discover";

const ip = "192.0.2.1";
const directory = { page: "directory" };
function fixture() {
  const repo = {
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
