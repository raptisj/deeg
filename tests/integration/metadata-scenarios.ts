import { randomUUID } from "node:crypto";
import { expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums, albumLinks, albumGenres } from "../../src/db/schema/app";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { metadataService } from "../../src/server/services/metadata";
import { MetadataError } from "../../src/server/metadata/contracts";

function group() {
  return { musicbrainzId: randomUUID(), title: "Record", artist: "A & B", firstReleaseDate: "1980" };
}

export function metadataScenarios(db: NodePgDatabase) {
  const repository = metadataRepository(db);

  test("candidate cache shares concurrent reads, limits each user and never persists a search", async () => {
    const item = group();
    const search = vi.fn().mockResolvedValue([item]);
    const service = metadataService(repository, { search, lookup: vi.fn() }, 10000);
    const owner = { id: randomUUID() };
    const request = { artist: item.artist, title: item.title };
    await Promise.all(Array.from({ length: 10 }, () => service.search(owner, request)));
    await expect(service.search(owner, request)).rejects.toMatchObject({ code: "RATE_LIMIT" });
    expect(await service.search({ id: randomUUID() }, request)).toEqual([item]);
    expect(search).toHaveBeenCalledTimes(1);
    expect(await repository.find(item.musicbrainzId)).toBeNull();
  });

  test("a lookup must confirm the selected artist, title and release group before saving", async () => {
    const item = group();
    const lookup = vi.fn().mockResolvedValue(item);
    const service = metadataService(repository, { search: vi.fn(), lookup }, 60000);
    for (const change of [{ artist: "Other" }, { title: "Other" }, { musicbrainzId: randomUUID() }]) {
      await expect(service.verify({ ...item, ...change })).rejects.toMatchObject({ code: "MISMATCH" });
    }
    expect(await repository.find(item.musicbrainzId)).toBeNull();
  });

  test("concurrent verification creates one album, three search links and reusable source facts", async () => {
    const item = group();
    const lookup = vi.fn().mockResolvedValue({ ...item, firstReleaseDate: "1980-06" });
    const service = metadataService(repository, { search: vi.fn(), lookup }, 60000);
    const results = await Promise.all(Array.from({ length: 5 }, () => service.verify(item)));
    const [first] = results;
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(results.every((result) => result.id === first.id)).toBe(true);
    expect(first.firstReleaseDate).toBe("1980-06");
    expect(first.provenance.url).toBe("https://musicbrainz.org/release-group/" + item.musicbrainzId);
    expect(await db.select().from(albums).where(eq(albums.musicbrainzReleaseGroupId, item.musicbrainzId))).toHaveLength(1);
    const links = await db.select().from(albumLinks).where(eq(albumLinks.albumId, first.id));
    expect(links).toHaveLength(3);
    expect(links.map((link) => link.platform).sort()).toEqual(["bandcamp", "spotify", "youtube"]);
    const offline = metadataService(repository, { search: vi.fn(), lookup: vi.fn().mockRejectedValue(new Error()) }, 60000);
    expect(await offline.verify(item)).toEqual(first);
    await expect(offline.verify({ ...item, title: "Mismatch" })).rejects.toMatchObject({ code: "MISMATCH" });
  });

  test("independent concurrent writes deduplicate albums and links at the database boundary", async () => {
    const item = group();
    const writes = await Promise.all(Array.from({ length: 5 }, () => repository.save(item, new Date())));
    expect(new Set(writes.map((row) => row.id)).size).toBe(1);
    expect(await db.select().from(albumLinks).where(eq(albumLinks.albumId, writes[0].id))).toHaveLength(3);
  });

  test("genre evidence shares verification, preserves the last good refresh and distinguishes empty", async () => {
    const item = group();
    const id = randomUUID();
    const artists = [{ id: randomUUID(), name: "Artist" }];
    const genres = [{ id, count: 7 }];
    const lookup = vi.fn().mockResolvedValue({ ...item, artists, genres });
    const service = metadataService(repository, { lookup, search: vi.fn() }, 60000);
    const [saved] = await Promise.all([service.verify(item), service.verify(item)]);
    await service.verify(item);
    expect(lookup).toHaveBeenCalledTimes(1);
    const rows = () => db.select().from(albumGenres).where(eq(albumGenres.albumId, saved.id));
    const album = async () => (await db.select().from(albums).where(eq(albums.id, saved.id)))[0];
    expect(await rows()).toMatchObject([{ genreId: id, support: 7, fetchedAt: saved.fetchedAt, source: "musicbrainz" }]);
    const next = new Date(saved.fetchedAt.getTime() + 100);
    await repository.save(item, next);
    await repository.save({ ...item, genres: [] }, new Date(1));
    expect(await rows()).toHaveLength(1);
    expect((await album()).genresFetchedAt).toEqual(saved.fetchedAt);
    expect((await album()).metadata).toMatchObject({ artists });
    await repository.save({ ...item, genres: [] }, next);
    expect(await rows()).toHaveLength(0);
    expect((await album()).genresFetchedAt).toEqual(next);
  });

  test("expired entries survive an outage and refresh in place without older writes winning", async () => {
    const item = group();
    const first = await repository.save(item, new Date(0));
    const lookup = vi.fn().mockRejectedValueOnce(new MetadataError("UNAVAILABLE"))
      .mockResolvedValueOnce({ ...item, firstReleaseDate: "1980-01-03" });
    const service = metadataService(repository, { lookup, search: vi.fn() }, 60000);
    await expect(service.verify(item)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(await repository.find(item.musicbrainzId)).toEqual(first);
    const refreshed = await service.verify(item);
    expect(refreshed.id).toBe(first.id);
    expect(refreshed.firstReleaseDate).toBe("1980-01-03");
    expect(await repository.save(item, new Date(1))).toEqual(refreshed);
    expect(await db.select().from(albumLinks).where(eq(albumLinks.albumId, first.id))).toHaveLength(3);
  });
}
