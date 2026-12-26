import { afterEach, expect, test, vi } from "vitest";
import { GET } from "../src/app/api/albums/search/route";

const { session, search, artwork } = vi.hoisted(() => ({
  session: vi.fn(), search: vi.fn(), artwork: vi.fn(),
}));
vi.mock("@/lib/auth", () => ({ getAppSession: session }));
vi.mock("@/db", () => ({ getDb: () => ({}) }));
vi.mock("@/server/services/metadata", () => ({ getMetadata: () => ({ search }) }));
vi.mock("@/server/services/artwork", () => ({ candidateArtwork: artwork }));

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
});

function request() {
  return new Request("https://example.test/api/albums/search?q=private-title", {
    headers: { "X-Cover-Search": "title", Cookie: "private-cookie" },
  });
}

test("search deadline covers session, queue and provider without logging private data", async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  session.mockResolvedValue({ user: { id: "private-owner" } });
  search.mockImplementation(() => new Promise(() => {}));
  const pending = GET(request());
  await vi.advanceTimersByTimeAsync(12000);
  const response = await pending;
  expect(response.status).toBe(504);
  expect(await response.json()).toMatchObject({ error: { code: "TIMEOUT" } });
  expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({
    requestId: response.headers.get("X-Request-Id"), event: "album_search",
    status: 504, mode: "title", elapsedMs: 12000, errorCode: "TIMEOUT",
  });
  expect(JSON.stringify(log.mock.calls)).not.toMatch(/private-|matchCount/);
});

test("slow artwork cannot lose successful candidates and logs only counts", async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  session.mockResolvedValue({ user: { id: "private-owner" } });
  search.mockResolvedValue([{ title: "private-result" }]);
  artwork.mockImplementation(() => new Promise(() => {}));
  const pending = GET(request());
  await vi.advanceTimersByTimeAsync(500);
  expect(await (await pending).json()).toEqual({ candidates: [{ title: "private-result" }] });
  expect(JSON.parse(log.mock.calls[0][0])).toMatchObject({ status: 200, artworkMs: 500, matchCount: 1 });
  expect(JSON.stringify(log.mock.calls)).not.toContain("private-");
});

test("no search without a session", async () => {
  vi.spyOn(console, "info").mockImplementation(() => {});
  session.mockResolvedValue(null);
  expect((await GET(request())).status).toBe(401);
  expect(search).not.toHaveBeenCalled();
});
