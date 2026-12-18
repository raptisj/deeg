import { randomUUID as id } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { musicBrainz } from "../src/server/metadata/musicbrainz";
import { MusicBrainzThrottle } from "../src/server/metadata/throttle";
import { parseRelease, reference, roles } from "../src/server/metadata/credits";
import { combine, type Evidence } from "../src/server/similarity/connections";
import { relatedResponse } from "../src/lib/related";

const group = { title: "Record", firstReleaseDate: "1980", artist: "Example", musicbrainzId: id() };
const edition = { id: id(), title: "Record", status: "Official", date: "1980-04" };
const browse = { "release-count": 1, "release-offset": 0, releases: [edition] };
const person = { id: id(), name: "Sam" };
const instrument = { "type-id": roles.recording.instrument, "target-type": "artist", direction: "backward",
  artist: person, attributes: ["guest", "bass"], "attribute-ids": { bass: id(), guest: id() } };
const composition = { "type-id": roles.work, "target-type": "work", direction: "forward",
  work: { id: id(), title: "Opening" }, attributes: ["cover"] };
const recording = { id: id(), relations: [instrument, composition, { ...composition, attributes: ["medley"] }] };
const track = { recording, title: "Opening", position: 1 };
const detail = {
  ...edition, "release-group": { id: group.musicbrainzId, "secondary-types": [] },
  "artist-credit": [{ artist: person }], relations: [],
  media: [{ position: 1, "track-count": 1, tracks: [track] }],
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("partial dates work, ambiguous or incomplete editions never mix", () => {
  expect(reference(browse, group)).toEqual(edition);
  expect(reference({ ...browse, "release-count": 0, releases: [] }, group)).toBe("empty");
  expect(reference({ ...browse, "release-count": 2 }, group)).toBe("ambiguous");
  expect(reference({ ...browse, "release-count": 2, releases: [edition, { ...edition, id: id() }] }, group)).toBe("ambiguous");
  for (const change of [{ date: "1981" }, { disambiguation: "deluxe" }, { status: "Bootleg" }]) {
    expect(reference({ ...browse, releases: [{ ...edition, ...change }] }, group)).toBe("ambiguous");
  }
  expect(() => parseRelease(detail, edition, id())).toThrow();
  expect(() => parseRelease({ ...detail, media: [{ ...detail.media[0], "track-count": 2 }] }, edition, group.musicbrainzId)).toThrow();
});

test("only two lookups, no per-track requests, explicit scoped relationships only", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(browse)).mockResolvedValueOnce(Response.json(detail));
  vi.stubGlobal("fetch", fetch);
  const api = musicBrainz("deeg/1 ( test@example.org )", new MusicBrainzThrottle());
  const pending = api.credits(group);
  await vi.advanceTimersByTimeAsync(1100);
  const data = await pending;
  if (typeof data === "string") throw new Error(data);
  expect(data.tracks[0].credits).toMatchObject([{ artistId: person.id, instrument: "bass" }]);
  expect(data.tracks[0].works).toEqual([{ workId: composition.work.id, title: "Opening" }]);
  expect(fetch).toHaveBeenCalledTimes(2);
  expect(fetch.mock.calls[0][0].searchParams.get("inc")).toBe("recordings");
  expect(fetch.mock.calls[0][0].searchParams.get("release-group")).toBe(group.musicbrainzId);
  expect(fetch.mock.calls[1][0].pathname).toBe("/ws/2/release/" + edition.id);
});

test("optional admission yields to a scan and skips a busy queue", async () => {
  const throttle = new MusicBrainzThrottle();
  const called = vi.fn();
  const pending = throttle.run(called, true);
  const scan = throttle.run(async () => 1);
  await expect(throttle.run(called, true)).rejects.toMatchObject({ code: "RATE_LIMIT" });
  await expect(pending).rejects.toMatchObject({ code: "RATE_LIMIT" });
  expect(await scan).toBe(1);
  expect(called).not.toHaveBeenCalled();
});

function album(): Evidence {
  return { albumId: id(), title: "Album", artist: "Artist", releaseId: id(), artists: [id()],
    people: [], works: [], recordings: [id()], savedAt: new Date().toISOString(), scannedAt: null };
}
const performer = () => ({ name: "Same name", artistId: id(), scope: "recording" as const, roleId: roles.recording.instrument });
const empty = { items: [] };

test("distinct people and compatible roles matter, names, aliases and repeats cannot inflate a connection", () => {
  const a = album(), b = album();
  const lead = performer(), guest = performer(), producer = { ...performer(), roleId: roles.recording.producer };
  a.people = [lead, guest, producer];
  b.people = [lead, { ...lead, name: "Alias" }, performer(), { ...guest, roleId: roles.recording.producer }];
  expect(combine(empty, a.albumId, [a, b], true)).toEqual(empty);
  b.people.push(producer);
  expect(combine(empty, a.albumId, [a, b], false)).toEqual(empty);
  const result = combine(empty, a.albumId, [a, b], true);
  expect(result.items[0].connection?.people.map(p => p.role)).toEqual(["performer", "producer"]);
  expect(relatedResponse.safeParse({ items: [...result.items, ...result.items] }).success).toBe(false);
  b.recordings = a.recordings;
  expect(combine(empty, a.albumId, [a, b], true)).toEqual(empty);
});

test("distinct recordings of one work can qualify, protecting the first two sound matches", () => {
  const a = album(), b = album();
  const workId = id();
  for (const item of [a, b]) item.works = [{ title: "Opening", workId, recordingId: item.recordings[0] }];
  const sound = relatedResponse.parse({ items: [1, 2, 3].map(() => ({
    albumId: id(), title: "Sound", artist: "Example", sameCredit: false, decade: null,
    savedAt: a.savedAt, scannedAt: null, sharedTags: [{ category: "genre", name: "jazz" }, { category: "mood", name: "warm" }],
  })) });
  expect(combine(sound, a.albumId, [a,b], false)).toEqual(sound);
  const result = combine(sound, a.albumId, [a,b], true);
  expect(result.items.slice(0,2)).toEqual(sound.items.slice(0,2));
  expect(result.items[2]).toMatchObject({ albumId: b.albumId, sharedTags: [], connection: { works: [{ workId }] } });
  b.artists = a.artists;
  expect(combine(sound, a.albumId, [a,b], true)).toEqual(sound);
});

test("explanation-only mode adds sources to eligible sound matches without changing order", () => {
  const a = album(), b = album(), c = album();
  const person = performer();
  a.people = [person];
  b.people = [person];
  const sound = relatedResponse.parse({ items: [c, b].map(row => ({
    albumId: row.albumId, title: row.title, artist: row.artist, sameCredit: false, decade: null,
    savedAt: row.savedAt, scannedAt: null, sharedTags: [{ category: "genre", name: "jazz" }, { category: "mood", name: "warm" }],
  })) });
  const result = combine(sound, a.albumId, [a,b,c], false);
  expect(result.items.map(item => item.albumId)).toEqual([c.albumId, b.albumId]);
  expect(result.items[1].connection).toMatchObject({
    currentRelease: a.releaseId, otherRelease: b.releaseId, people: [{ artistId: person.artistId }],
  });
  expect(combine(sound, a.albumId, [], true)).toEqual(sound);
});

test("connection-only ordering is stable and never includes repeat headline artists or placeholders", () => {
  const a = album();
  const lead = { ...performer(), artistId: a.artists[0] };
  a.people = [lead, { ...performer(), name: "[unknown]" }, performer(), performer()];
  const weak = { ...album(), artists: a.artists, people: a.people.slice(0, 3) };
  const rows = Array.from({ length: 5 }, () => ({ ...album(), people: a.people.slice(2), savedAt: a.savedAt }));
  const items = combine(empty, a.albumId, [a,weak,...rows], true).items;
  expect(items.map(i => i.albumId)).toEqual(rows.map(row => row.albumId).sort().slice(0, 3));
  expect(combine(empty, a.albumId, [a,weak,...rows.reverse()], true).items).toEqual(items);
});

test("a deferred optional request cannot hold the next scan in the queue", async () => {
  const throttle = new MusicBrainzThrottle();
  throttle.defer("30");
  const task = vi.fn();
  await expect(throttle.run(task, true)).rejects.toMatchObject({ code: "RATE_LIMIT" });
  expect(task).not.toHaveBeenCalled();
});

test("a strict majority can establish the standard programme across equivalent and extended editions", () => {
  const a = recording.id, b = id(), extra = id();
  function version(ids: string[], date = "1980") {
    return { ...edition, date, id: id(), media: [{ position: 1, "track-count": ids.length,
      tracks: ids.map((key, i) => ({ position: i + 1, recording: { id: key } })) }] };
  }
  function choose(...releases: ReturnType<typeof version>[]) {
    return reference({ ...browse, "release-count": releases.length, releases }, group);
  }
  const standard = version([a,b]), other = version([a,b]), partial = version([a,b], "1980-04");
  const extended = version([a,b,extra]);
  const result = choose(extended, partial, standard, other);
  expect(result).toMatchObject({ id: [standard.id, other.id].sort()[0], programme: [a,b] });
  expect(choose(other, standard, partial, extended)).toEqual(result);
  expect(choose(standard, extended)).toBe("ambiguous");
  expect(choose(standard, other, version([b,a]))).toBe("ambiguous");
  expect(choose(standard, other, version([a,extra]))).toBe("ambiguous");
  expect(choose(standard, other, version([extra,a,b]))).toBe("ambiguous");
  expect(choose(standard, standard, extended)).toBe("ambiguous");
  partial.media[0]["track-count"]++;
  expect(choose(standard, other, partial)).toBe("ambiguous");
  expect(() => parseRelease(detail, { ...edition, programme: [extra] }, group.musicbrainzId))
    .toThrow(expect.objectContaining({ code: "MISMATCH" }));
});

test("credits wait for Retry-After outside the queue and preserve stage diagnostics", async () => {
  vi.useFakeTimers();
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json(browse))
      .mockResolvedValueOnce(new Response("private", { status: 503, headers: { "Retry-After": "3" } }))
      .mockResolvedValueOnce(Response.json(detail));
    vi.stubGlobal("fetch", fetch);
    const pending = musicBrainz("deeg/1 ( test@example.org )", new MusicBrainzThrottle()).credits(group);
    await vi.advanceTimersByTimeAsync(3999);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await pending).toMatchObject({ releaseId: edition.id });
    const events = log.mock.calls.map(([line]) => JSON.parse(line));
    expect(events).toMatchObject([
      { stage: "release", attempt: 1, httpStatus: 503, outcome: "retry", delayMs: 3000 },
      { stage: "release", attempt: 2, httpStatus: 200, outcome: "complete" },
    ]);
    expect(events[1].requestId).toBe(events[0].requestId);
  } finally { log.mockRestore(); }
});

test("credits retry transport failures twice but skip permanent errors and excessive deferrals", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockRejectedValue(new Error("private diagnostic"));
  vi.stubGlobal("fetch", fetch);
  const api = () => musicBrainz("deeg/1 ( test@example.org )", new MusicBrainzThrottle());
  const pending = expect(api().credits(group)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  await vi.advanceTimersByTimeAsync(4500);
  await pending;
  expect(fetch).toHaveBeenCalledTimes(3);
  for (const status of [404, 429]) {
    fetch.mockResolvedValueOnce(new Response(null, { status, headers: { "retry-after": "60" } }));
    await expect(api().credits(group)).rejects.toMatchObject({ code: status === 404 ? "NOT_FOUND" : "UNAVAILABLE" });
  }
  expect(fetch).toHaveBeenCalledTimes(5);
});

test("invalid MusicBrainz data reports only safe validation fields", async () => {
  const log = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ...browse, releases: [{ ...edition, id: "private" }] }));
    vi.stubGlobal("fetch", fetch);
    await expect(musicBrainz("deeg/1 ( test@example.org )", new MusicBrainzThrottle()).credits(group)).rejects.toThrow();
    expect(fetch).toHaveBeenCalledTimes(1);
    const line = log.mock.calls[0][0];
    expect(JSON.parse(line)).toMatchObject({ stage: "browse", outcome: "failed", errorCode: "VALIDATION",
      httpStatus: 200, path: ["releases", 0, "id"] });
    for (const value of ["private", "example.org", group.musicbrainzId, group.title]) expect(line).not.toContain(value);
  } finally { log.mockRestore(); }
});
