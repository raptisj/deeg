import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { catalogue } from "../src/server/services/catalogue";
import { MetadataError } from "../src/server/metadata/contracts";

const { session, read, search, verify, recordSearch } = vi.hoisted(() => ({
  recordSearch: vi.fn(), session: vi.fn(), read: vi.fn(), search: vi.fn(), verify: vi.fn(),
}));
vi.mock("../src/lib/auth", () => ({ getAppSession: session }));
vi.mock("../src/db", () => ({ getDb: () => ({}) }));
vi.mock("../src/server/repositories/discovery", () => ({
  discoveryRepository: () => ({ catalogue: read, recordSearch }),
}));
vi.mock("../src/server/services/metadata", () => ({ getMetadata: () => ({ search, verify }) }));

const origin = "https://example.test";
const q = "Echo";
const musicbrainzId = crypto.randomUUID();
const group = { musicbrainzId, artist: "Artist", title: q, firstReleaseDate: null };
function post(input: object, account = "owner", from = origin) {
  return catalogue(new Request(origin + "/api/albums/catalogue", {
    method: "POST", body: JSON.stringify(input),
    headers: { "Content-Type": "application/json", origin: from, "X-Expected-Account": account },
  }));
}
beforeEach(() => {
  vi.stubEnv("BETTER_AUTH_URL", origin);
  session.mockResolvedValue({ user: { id: "owner" } });
  read.mockResolvedValue([]);
  search.mockResolvedValue([group]);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

test("catalogue queries are private, bounded and independent of providers", async () => {
  session.mockResolvedValueOnce(null);
  expect((await post({ q })).status).toBe(401);
  expect((await post({ q }, "other")).status).toBe(401);
  expect((await post({ q }, "owner", "https://other.test")).status).toBe(403);
  for (const data of [{ q: " " }, { q, owner: "other" }, { ids: Array(11).fill(musicbrainzId) }, { q, ...group }]) {
    expect((await post(data)).status).toBe(400);
  }
  expect(read).not.toHaveBeenCalled();
  const response = await post({ q: " Echo " });
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(read).toHaveBeenCalledWith({ q });
  expect(search).not.toHaveBeenCalled();
  expect(verify).not.toHaveBeenCalled();
});

test("only server-selected MusicBrainz candidates reach verification", async () => {
  expect((await post({ q, musicbrainzId: crypto.randomUUID() })).status).toBe(400);
  expect(verify).not.toHaveBeenCalled();
  verify.mockRejectedValueOnce(new MetadataError("MISMATCH"));
  expect((await post({ q, musicbrainzId })).status).toBe(409);
  expect(recordSearch).not.toHaveBeenCalled();
  const album = { ...group, albumId: crypto.randomUUID(), status: null, libraryItemId: null };
  read.mockResolvedValueOnce([]).mockResolvedValueOnce([album]);
  expect((await post({ q, musicbrainzId })).status).toBe(200);
  expect(search).toHaveBeenCalledWith(expect.objectContaining({ id: "owner" }), { q });
  expect(verify).toHaveBeenCalledWith(group);
  expect(read).toHaveBeenCalledWith({ ids: [musicbrainzId] });
  expect(recordSearch).toHaveBeenCalledWith(album, expect.any(String));
});

test("only explicit verification records a local match, even during an upstream outage", async () => {
  const album = { ...group, albumId: crypto.randomUUID(), status: null, libraryItemId: null };
  read.mockResolvedValue([album]);
  const verificationId = crypto.randomUUID();
  await post({ q });
  await post({ ids: [musicbrainzId] });
  expect((await post({ q, musicbrainzId, verificationId }, "other")).status).toBe(401);
  expect((await post({ q, musicbrainzId, verificationId: "invalid" })).status).toBe(400);
  expect(recordSearch).not.toHaveBeenCalled();
  expect((await post({ q, musicbrainzId, verificationId })).status).toBe(200);
  expect(search).not.toHaveBeenCalled();
  expect(recordSearch).toHaveBeenCalledWith(album, verificationId);
});
