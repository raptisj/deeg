import { afterEach, expect, test, vi } from "vitest";
import { checkCover } from "../src/server/metadata/cover-art";
import { releaseGroup } from "../src/server/metadata/contracts";
import { musicBrainz } from "../src/server/metadata/musicbrainz";
import { listeningLinks } from "../src/server/metadata/links";
import { MusicBrainzThrottle } from "../src/server/metadata/throttle";

const id = "3bd76d40-7f0e-36b7-9348-91a33afee20e";
const raw = {
  id, title: "Test? #1 / 世界", "first-release-date": "2024-02",
  "artist-credit": [{ name: "A", joinphrase: " & " }, { name: "B" }],
  releases: [{ title: "Ignore this pressing" }], tags: [{ name: "ignored" }],
};
const agent = "deeg/0.1 ( contact@example.com )";
const client = () => musicBrainz(agent, new MusicBrainzThrottle());

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test.each(["2024", "2024-02", "2024-02-29", "", undefined, null])("preserves date precision %s", (value) => {
  expect(releaseGroup.parse({ ...raw, "first-release-date": value })).toEqual({
    musicbrainzId: id, title: raw.title, artist: "A & B", firstReleaseDate: value || null,
  });
});

test.each(["2024-15", "2021-02-29", "yesterday"])("rejects invalid date %s", (date) => {
  expect(releaseGroup.safeParse({ ...raw, "first-release-date": date }).success).toBe(false);
});

test("search escapes Lucene syntax, limits fields and deduplicates canonical MBIDs", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ "release-groups": [raw, raw] }));
  vi.stubGlobal("fetch", fetch);
  const hits = await client().search({ artist: "AC/DC", title: 'a" OR *:*' });
  expect(hits).toEqual([releaseGroup.parse(raw)]);
  const [url, options] = fetch.mock.calls[0];
  expect(url.origin + url.pathname).toBe("https://musicbrainz.org/ws/2/release-group/");
  expect(url.searchParams.get("query")).toBe(String.raw`artist:"AC\/DC" AND releasegroup:"a\" OR \*\:\*"`);
  expect(url.searchParams.get("fmt")).toBe("json");
  expect(options).toMatchObject({ headers: { "User-Agent": agent }, redirect: "error", cache: "no-store" });
});

test("free text searches both fields, returning an empty list for no hits", async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ "release-groups": [] }));
  vi.stubGlobal("fetch", fetch);
  expect(await client().search({ q: "a b" })).toEqual([]);
  expect(fetch.mock.calls[0][0].searchParams.get("query")).toContain('artist:"a" OR releasegroup:"a"');
});

test("listening searches encode untrusted characters and use fixed origins", () => {
  const links = listeningLinks(releaseGroup.parse(raw));
  const term = encodeURIComponent("A & B " + raw.title);
  expect(links.map((link) => link.url)).toEqual([
    "https://open.spotify.com/search/" + term, "https://www.youtube.com/results?search_query=" + term,
    "https://bandcamp.com/search?q=" + term,
  ]);
  expect(links.every((link) => link.linkType === "search" && !new URL(link.url).hash)).toBe(true);
});

test("no outbound request with invalid agent or malformed MBID", async () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  await expect(musicBrainz("anonymous").lookup(id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  await expect(client().lookup("../release")).rejects.toMatchObject({ code: "INVALID_INPUT" });
  expect(fetch).not.toHaveBeenCalled();
});

test("an unrelated MBID, missing required credits and malformed JSON fail safely", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...raw, id: crypto.randomUUID() }))
    .mockResolvedValueOnce(Response.json({ ...raw, "artist-credit": [] }))
    .mockResolvedValueOnce(new Response("private response"));
  vi.stubGlobal("fetch", fetch);
  for (let i = 0; i < 3; i++) {
    await expect(client().lookup(id)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  }
});

test("two clients serialize search and lookup, including slow responses", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockImplementationOnce(async () => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return Response.json({ "release-groups": [raw] });
  }).mockResolvedValueOnce(Response.json(raw)).mockResolvedValueOnce(Response.json(raw));
  vi.stubGlobal("fetch", fetch);
  const throttle = new MusicBrainzThrottle();
  const a = musicBrainz(agent, throttle);
  const b = musicBrainz(agent, throttle);
  const results = Promise.all([a.search({ q: "a" }), b.lookup(id), a.lookup(id)]);
  await vi.advanceTimersByTimeAsync(1499);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1000);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await results;
  expect(fetch).toHaveBeenCalledTimes(3);
  expect(fetch.mock.calls[1][0].searchParams.get("inc")).toBe("artist-credits genres");
});

test("Retry-After delays the next attempt and retries stop after two requests", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockImplementation(() =>
    Promise.resolve(new Response(null, { status: 503, headers: { "Retry-After": "3" } })));
  vi.stubGlobal("fetch", fetch);
  const check = expect(client().lookup(id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  await vi.advanceTimersByTimeAsync(2999);
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  await check;
  expect(fetch).toHaveBeenCalledTimes(2);
});

test("long HTTP-date cooldowns block other requests without sleeping indefinitely", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, {
    status: 429, headers: { "Retry-After": new Date(Date.now() + 60000).toUTCString() },
  })).mockResolvedValueOnce(Response.json(raw));
  vi.stubGlobal("fetch", fetch);
  const api = client();
  await expect(api.lookup(id)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  await expect(api.search({ q: "test" })).rejects.toMatchObject({ code: "UNAVAILABLE" });
  expect(fetch).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60000);
  expect((await api.lookup(id)).musicbrainzId).toBe(id);
});

test("a missing release and network outage have distinct safe errors", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockRejectedValueOnce(new Error("private diagnostic")));
  await expect(client().lookup(id)).rejects.toMatchObject({ code: "NOT_FOUND", retryable: false });
  await expect(client().lookup(id)).rejects.toMatchObject({ code: "UNAVAILABLE", message: "Metadata service unavailable." });
});

test.each([
  [307, "https://archive.org/download/example.jpg", "available"],
  [307, "https://archive.org.invalid/example.jpg", null],
  [307, "", null],
  [404, "", "missing"],
  [503, "", null],
  [429, "", null],
] as const)("cover availability %s %s", async (status, location, expected) => {
  vi.stubEnv("MUSICBRAINZ_USER_AGENT", agent);
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status, headers: { location } }));
  vi.stubGlobal("fetch", fetcher);
  expect(await checkCover(id, new MusicBrainzThrottle())).toBe(expected);
  expect(fetcher).toHaveBeenCalledExactlyOnceWith(
    "https://coverartarchive.org/release-group/" + id + "/front-500",
    expect.objectContaining({ method: "HEAD", redirect: "manual", cache: "no-store" }),
  );
});

test("scan searches back off after network and HTTP failures and log only safe fields", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn()
    .mockRejectedValueOnce(new Error("private diagnostic"))
    .mockResolvedValueOnce(new Response(null, { status: 503, headers: { "Retry-After": "4" } }))
    .mockResolvedValueOnce(Response.json({ "release-groups": [raw] }));
  vi.stubGlobal("fetch", fetch);
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const trace = { requestId: crypto.randomUUID(), deadline: Date.now() + 10000 };
    const pending = client().search({ artist: "private artist", title: "private album" }, trace);
    await vi.advanceTimersByTimeAsync(1499);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(4000);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toHaveLength(1);
    const common = { event: "musicbrainz_scan", stage: "search", requestId: trace.requestId,
      outcome: "retry", errorCode: "UNAVAILABLE" };
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      { ...common, attempt: 1, delayMs: 1500 },
      { ...common, attempt: 2, delayMs: 4000, httpStatus: 503 },
    ]);
  } finally {
    log.mockRestore();
  }
});

test("scan lookups retry a timeout but never overrun the deadline or retry a missing album", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn()
    .mockRejectedValueOnce(new Error("timeout"))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 404 }));
  vi.stubGlobal("fetch", fetch);
  const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(AbortSignal.abort());
  try {
    const trace = { requestId: crypto.randomUUID(), deadline: Date.now() + 2000 };
    const pending = expect(client().lookup(id, trace)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await vi.advanceTimersByTimeAsync(1500);
    await pending;
    expect(timeout).toHaveBeenLastCalledWith(500);
    expect(fetch).toHaveBeenCalledTimes(2);
    await expect(client().lookup(id, trace)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(fetch).toHaveBeenCalledTimes(3);
  } finally {
    timeout.mockRestore();
  }
});

test("community evidence always shares the artist-credit lookup", async () => {
  const genres = [{ id, name: "test", count: 2 }, { id: id.toUpperCase(), name: "duplicate", count: 4 }];
  const payload = { ...raw, genres, "artist-credit": [{ name: "Artist", artist: { id } }] };
  const fetch = vi.fn().mockImplementation(async () => Response.json(payload));
  vi.stubGlobal("fetch", fetch);
  expect(await client().lookup(id)).toMatchObject({
    genres: [{ id, count: 4 }], artists: [{ id, name: "Artist" }],
  });
  expect(fetch.mock.calls[0][0].searchParams.get("inc")).toBe("artist-credits genres");
  expect(fetch).toHaveBeenCalledTimes(1);
});

test("incomplete genre data is ignored independently of verified identity", async () => {
  const valid = { id, name: "test", count: 3 };
  for (const genres of [null, undefined, {}, [valid, { ...valid, id: "invalid" }],
    [{ ...valid, count: 1.5 }], [{ ...valid, count: "3" }], Array(501).fill(valid)]) {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...raw, genres })));
    expect(await client().lookup(id)).toEqual(releaseGroup.parse(raw));
  }
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...raw, genres: [] })));
  expect((await client().lookup(id)).genres).toEqual([]);
});

test("manual searches stop retries at the deadline and honor the shared cooldown", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockRejectedValueOnce(new Error("private diagnostic"))
    .mockResolvedValueOnce(new Response(null, { status: 503, headers: { "Retry-After": "4" } }));
  vi.stubGlobal("fetch", fetch);
  const api = client();
  const metrics = { cache: "miss" as const, queueMs: 0, providerMs: 0, retries: 0 };
  const trace = { requestId: crypto.randomUUID(), deadline: Date.now() + 5000, metrics };
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const pending = expect(api.search({ q: "private title" }, trace)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await vi.advanceTimersByTimeAsync(1500);
    await pending;
    expect(metrics.retries).toBe(1);
    await expect(api.search({ q: "private other" }, { ...trace, deadline: Date.now() + 1000 }))
      .rejects.toMatchObject({ code: "TIMEOUT" });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain("private");
  } finally {
    log.mockRestore();
  }
});

test("expired queued searches do not start or consume the next request slot", async () => {
  vi.useFakeTimers();
  const throttle = new MusicBrainzThrottle();
  const first = Promise.withResolvers<void>();
  const pending = throttle.run(() => first.promise);
  const expired = vi.fn();
  const next = expect(throttle.run(expired, false, Date.now() + 1000)).rejects.toMatchObject({ code: "TIMEOUT" });
  await vi.advanceTimersByTimeAsync(1500);
  first.resolve();
  await Promise.all([pending, next]);
  expect(expired).not.toHaveBeenCalled();
  await expect(throttle.run(async () => 1)).resolves.toBe(1);
});

test("manual searches recover from two consecutive 503s within the request budget", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ "release-groups": [raw] }));
  vi.stubGlobal("fetch", fetch);
  const metrics = { cache: "miss" as const, queueMs: 0, providerMs: 0, retries: 0 };
  const trace = { requestId: crypto.randomUUID(), deadline: Date.now() + 12000, metrics };
  const pending = client().search({ q: "private title" }, trace);
  await vi.advanceTimersByTimeAsync(4499);
  expect(fetch).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(await pending).toHaveLength(1);
  expect(metrics.retries).toBe(2);
  expect(fetch).toHaveBeenCalledTimes(3);
});
