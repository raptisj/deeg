import { publicDiscoverRepository } from "../../src/server/repositories/public-discover";
import { randomUUID as id } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { aiUsage, albumCredits, albumInsights, userSettings, albums, albumWorks, libraryItems, snapshots } from "../../src/db/schema/app";
import { user } from "../../src/db/schema/auth";
import { readAIConfig } from "../../src/server/ai/config";
import { roles } from "../../src/server/metadata/credits";
import { creditRepository } from "../../src/server/repositories/credits";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { albumService } from "../../src/server/services/albums";
import { refreshCredits } from "../../src/server/services/credits";

function details(workId = id()) {
  return {
    title: "Record", date: "1980", releaseId: id(), artists: [id()], compilation: false,
    credits: [{ artistId: id(), name: "Sam", roleId: roles.release.producer,
      role: "producer" as const, instrument: null, instrumentId: null }],
    tracks: [{ title: "Song", recordingId: id(), disc: 1, position: 1, credits: [], works: [{ workId, title: "Work" }] }],
  };
}

export function creditScenarios(db: NodePgDatabase) {
  async function create() {
    const group = { artist: "Example", musicbrainzId: id(), title: "Record", firstReleaseDate: "1980" };
    const artists = [{ id: id(), name: "Example" }];
    const album = await metadataRepository(db).save({ ...group, artists }, new Date());
    const repo = creditRepository(db, album.id, group.musicbrainzId);
    const expire = () => db.update(snapshots).set({ retryAt: new Date(0) }).where(eq(snapshots.albumId, album.id));
    return { group, album, artists, repo, expire };
  }

  test("public catalogue reads never refresh missing or stale credits or expose private fields", async () => {
    const { group, album, repo, expire } = await create();
    const catalog = publicDiscoverRepository({ select: db.select.bind(db) });
    const network = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("unexpected provider call"));
    vi.stubEnv("MUSICBRAINZ_CREDITS_FETCH", "true");
    vi.stubEnv("MUSICBRAINZ_CREDITS_DISPLAY", "true");
    vi.stubEnv("COVER_ART_ENABLED", "true");
    try {
      const expected = { ...group, source: { source: "musicbrainz", entity: "release-group",
        url: "https://musicbrainz.org/release-group/" + group.musicbrainzId }, credits: null };
      const read = () => catalog.album(group.musicbrainzId);
      expect(await catalog.album(id())).toBeNull();
      expect(await read()).toEqual(expected);
      const record = details();
      await repo.finish((await repo.claim()).generation, record, 0);
      expect(await read()).toEqual({ ...expected, credits: record });
      vi.stubEnv("MUSICBRAINZ_CREDITS_DISPLAY", "false");
      expect(await read()).toEqual(expected);
      vi.stubEnv("MUSICBRAINZ_CREDITS_DISPLAY", "true");
      await expire();
      expect(await read()).toEqual(expected);
      expect((await repo.read()).refresh).toBe(true);
      await db.update(albums).set({ provenance: {} }).where(eq(albums.id, album.id));
      expect(await read()).toBeNull();
      expect(network).not.toHaveBeenCalled();
    } finally {
      network.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  test("newer generations win, re-verification and transient failures preserve the last good release", async () => {
    const { group, album, artists, repo, expire } = await create();
    const old = await repo.claim();
    expect(await repo.claim()).toBeUndefined();
    await expire();
    const next = await repo.claim();
    const record = details();
    await repo.finish(next.generation, record, 0);
    await repo.finish(old.generation, details(), 0);
    await metadataRepository(db).save(group, new Date());
    const [saved] = await db.select().from(albums).where(eq(albums.id, album.id));
    expect(saved.metadata).toEqual({ artists });
    expect(await repo.read()).toEqual({ details: record, stale: false, refresh: false });
    await expire();
    const start = Date.now();
    await repo.finish((await repo.claim()).generation, "failed", 0);
    const [failure] = await db.select().from(snapshots).where(eq(snapshots.albumId, album.id));
    expect(failure.retryAt.getTime()).toBeGreaterThanOrEqual(start + 300000);
    expect(failure.retryAt.getTime()).toBeLessThanOrEqual(Date.now() + 300000);
    expect(await repo.read()).toEqual({ details: record, stale: true, refresh: false });
    await expire();
    await repo.finish((await repo.claim()).generation, "ambiguous", 1);
    expect((await repo.read()).details).toBeNull();
    await expire();
    await repo.finish((await repo.claim()).generation, "failed", 2);
    expect((await repo.read()).details).toBeNull();
    await expire();
    await repo.finish((await repo.claim()).generation, "empty", 3);
    expect((await repo.read()).details).toBeNull();
    expect(await db.select().from(albumWorks).where(eq(albumWorks.albumId, album.id))).toHaveLength(0);
    expect(await db.select().from(albumCredits).where(eq(albumCredits.albumId, album.id))).toHaveLength(0);
  });

  test("one authorized refresh, independent connections and immediate revocation without AI", async () => {
    const a = await create(), b = await create();
    const owner = { id: id() };
    await db.insert(user).values({ ...owner, name: "Test", email: owner.id + "@example.org" });
    const factory = vi.fn(() => { throw new Error("No AI"); });
    const service = albumService(db, owner, readAIConfig({ ...process.env, GEMINI_MODEL: "test-model" }), factory);
    const workId = id();
    const load = vi.fn().mockResolvedValueOnce(details(workId)).mockResolvedValueOnce(details(workId));
    const refresh = () => refreshCredits(db, owner, a.album.id, load);
    try {
      vi.stubEnv("MUSICBRAINZ_CREDITS_FETCH", "true");
      vi.stubEnv("MUSICBRAINZ_CREDITS_DISPLAY", "true");
      await expect(refresh()).rejects.toMatchObject({ code: "NOT_FOUND" });
      expect(load).not.toHaveBeenCalled();
      await db.insert(libraryItems).values([a,b].map(item => ({ userId: owner.id, albumId: item.album.id })));
      const [x,y] = await Promise.all([refresh(), refresh()]);
      expect(x.details).toBeTruthy();
      expect(x).toEqual(y);
      await refresh();
      expect(load).toHaveBeenCalledTimes(1);
      await refreshCredits(db, owner, b.album.id, load);
      expect(await service.related(a.album.id)).toEqual({ items: [] });
      vi.stubEnv("MUSICBRAINZ_CONNECTIONS", "true");
      expect(await service.related(a.album.id)).toMatchObject({ items: [{ albumId: b.album.id, sharedTags: [] }] });
      await db.insert(userSettings).values({ userId: owner.id, preferredProvider: "openai", billingMode: "byok" });
      await db.insert(albumInsights).values([a,b].map(item => ({
        userId: owner.id, albumId: item.album.id, summary: "Sound", provider: "openai" as const,
        model: "test-model", promptVersion: "enrich_v1", genres: ["soul"], moods: ["Dreamy"],
      })));
      const combined = await service.related(a.album.id);
      expect(combined.items).toHaveLength(1);
      expect(combined.items[0].sharedTags).toHaveLength(2);
      expect(combined.items[0].connection).toBeDefined();
      const saved = (await service.read(a.album.id))!.insights!;
      await service.edit(a.album.id, { revision: saved.revision, changes: { moods: [] } });
      const remaining = await service.related(a.album.id);
      expect(remaining.items).toHaveLength(1);
      expect(remaining.items[0]).toMatchObject({
        albumId: b.album.id, sharedTags: [], decade: null, sameCredit: false, connection: combined.items[0].connection,
      });
      vi.stubEnv("VOCABULARY_LEGACY_SCORING", "true");
      expect(await service.related(a.album.id)).toEqual(remaining);
      const edited = (await service.read(a.album.id))!.insights!;
      await service.edit(a.album.id, { revision: edited.revision, personal: null });
      expect((await service.related(a.album.id)).items[0].sharedTags).toHaveLength(2);
      // Two matching historical terms have no active mapping. Only rollback may
      // explain the match with them. Both modes retain the identical work.
      await db.insert(albumInsights).values([a,b].map(item => ({
        userId: owner.id, albumId: item.album.id, summary: "Other", provider: "gemini" as const,
        model: "test-model", promptVersion: "enrich_v1", genres: ["shoe gaze"], moods: ["Unmapped test mood"],
      })));
      await db.update(userSettings).set({ preferredProvider: "gemini" }).where(eq(userSettings.userId, owner.id));
      const legacy = await service.related(a.album.id);
      expect(legacy.items).toHaveLength(1);
      expect(legacy.items[0]).toMatchObject({
        connection: combined.items[0].connection,
        sharedTags: [{ name: "shoegaze" }, { name: "unmapped test mood" }],
      });
      vi.stubEnv("VOCABULARY_LEGACY_SCORING", "false");
      expect(await service.related(a.album.id)).toEqual(remaining);
      await db.update(userSettings).set({ preferredProvider: "openai" }).where(eq(userSettings.userId, owner.id));
      expect(await service.related(a.album.id)).toEqual(combined);
      expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id))).toHaveLength(0);
      const other = { id: id() };
      await expect(refreshCredits(db, other, a.album.id, load)).rejects.toMatchObject({ code: "NOT_FOUND" });
      await db.delete(libraryItems).where(eq(libraryItems.albumId, b.album.id));
      expect(await service.related(a.album.id)).toEqual({ items: [] });
      expect(load).toHaveBeenCalledTimes(2);
      expect(factory).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
}
