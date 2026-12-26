import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { aiUsage, albumInsights, albums, scans, userSettings } from "../../src/db/schema/app";
import { user } from "../../src/db/schema/auth";
import { parseDiscoveryQuery } from "../../src/lib/discovery";
import { readAIConfig } from "../../src/server/ai/config";
import { aiRepository } from "../../src/server/repositories/ai";
import { discoveryRepository } from "../../src/server/repositories/discovery";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { readDigs } from "../../src/server/repositories/digs";
import { shopRepository } from "../../src/server/repositories/shops";
import { albumService } from "../../src/server/services/albums";

export function discoveryScenarios(db: NodePgDatabase) {
  async function fixture() {
    const owner = { id: randomUUID() };
    await db.insert(user).values({ ...owner, name: "Test", email: owner.id + "@example.com" });
    const album = await metadataRepository(db).save({
      title: "Echo 100%", artist: "A_B", firstReleaseDate: "1980", musicbrainzId: randomUUID(),
    }, new Date());
    const repo = discoveryRepository(db, owner);
    const service = albumService(db, owner, readAIConfig(process.env));
    async function scan(albumId = album.id, confirmed = true) {
      const [row] = await db.insert(scans).values({
        albumId, status: confirmed ? "completed" : "failed", userId: owner.id,
        scannedAt: confirmed ? new Date("2026-01-02T03:04:05Z") : null, idempotencyKey: randomUUID(),
      }).returning();
      return row.id;
    }
    return { owner, album, repo, service, scan };
  }

  test("catalogue exposes only verified facts and own status, without scans or AI reservations", async () => {
    const a = await fixture();
    const b = await fixture();
    const { id, musicbrainzId, artist, title, firstReleaseDate } = a.album;
    const facts = { albumId: id, musicbrainzId, artist, title, firstReleaseDate };
    const ids = [musicbrainzId, musicbrainzId];
    await expect(a.repo.save(id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(a.repo.save(id, "have", b.album.musicbrainzId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const saved = await a.repo.save(id, "have", musicbrainzId);
    expect(await a.repo.catalogue({ ids })).toEqual([{ ...facts, status: "have", libraryItemId: saved.row.id }]);
    expect(await b.repo.catalogue({ ids })).toEqual([{ ...facts, status: null, libraryItemId: null }]);
    for (const q of ["a_B", "eCHO 100%"]) {
      expect((await b.repo.catalogue({ q })).some(row => row.albumId === id)).toBe(true);
    }
    const other = await b.repo.save(id, "want", musicbrainzId);
    expect((await b.repo.save(id, "have", musicbrainzId)).created).toBe(false);
    expect(await b.repo.catalogue({ ids })).toEqual([{ ...facts, status: "want", libraryItemId: other.row.id }]);
    for (const { owner } of [a, b]) {
      expect(await db.select().from(scans).where(eq(scans.userId, owner.id))).toHaveLength(0);
      expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id))).toHaveLength(0);
    }
    await db.update(albums).set({ provenance: {} }).where(eq(albums.id, b.album.id));
    expect(await a.repo.catalogue({ ids: [b.album.musicbrainzId] })).toEqual([]);
    await expect(a.repo.save(b.album.id, "want", b.album.musicbrainzId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("manual verification is private, replay-safe and independent of scans, digs and Library", async () => {
    const { owner, album, repo, service, scan } = await fixture();
    const other = await fixture();
    const [match] = await repo.catalogue({ ids: [album.musicbrainzId] });
    const key = randomUUID();
    await Promise.all([repo.recordSearch(match, key), repo.recordSearch(match, key)]);
    const history = await repo.list("scans", { limit: 20, total: "1", q: "Echo" });
    expect(history.total).toBe(1);
    expect(history.items[0]).toMatchObject({ manualSearch: true, albumId: album.id, shop: null });
    const id = history.items[0].id;
    expect((await repo.list("library", { limit: 20 })).items).toEqual([]);
    expect((await readDigs(db, owner, { view: "home" })).digs).toEqual([]);
    expect(await other.service.read(album.id)).toBeNull();
    await expect(other.repo.removeScan(id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(shopRepository(db, owner).edit(id, null)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await service.read(album.id)).toMatchObject({ hasScan: false, libraryItemId: null });
    await expect(service.generate(album.id, randomUUID())).rejects.toMatchObject({ code: "SCAN_REQUIRED" });
    expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id))).toHaveLength(0);
    await repo.removeScan(id);
    expect(await service.read(album.id)).toBeNull();
    await scan();
    await repo.recordSearch(match, randomUUID());
    expect(await service.read(album.id)).toMatchObject({ hasScan: true });
    const rows = await repo.list("scans", { limit: 20 });
    expect(rows.items).toHaveLength(2);
    await repo.save(album.id, "want", album.musicbrainzId);
    await repo.removeScan(rows.items.find(item => item.manualSearch)!.id);
    expect((await repo.list("library", { limit: 20 })).items).toHaveLength(1);
  });

  test("both lists only expose available artwork while enabled", async () => {
    const { repo, album, scan } = await fixture();
    await scan();
    await repo.save(album.id);
    const url = "https://coverartarchive.org/release-group/" + album.musicbrainzId + "/front-500";
    async function check(expected: string | null) {
      for (const kind of ["scans", "library"] as const) {
        expect((await repo.list(kind, { limit: 1 })).items[0].artworkUrl).toBe(expected);
      }
    }
    try {
      vi.stubEnv("COVER_ART_ENABLED", "true");
      await check(null);
      await db.update(albums).set({
        artworkStatus: "available", artworkUrl: url, artworkCheckedAt: new Date(), artworkSource: "cover-art-archive",
      }).where(eq(albums.id, album.id));
      await check(url);
      vi.stubEnv("COVER_ART_ENABLED", "false");
      await check(null);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("history keeps repeat events and uses stable cursors, literal search and completed rows only", async () => {
    const { repo, album, scan } = await fixture();
    const ids = [await scan(), await scan(), await scan()].sort().reverse();
    const failed = await scan(album.id, false);
    await expect(repo.removeScan(failed)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const first = await repo.list("scans", { limit: 2, q: "eCHO 100%", total: "1" });
    expect(first.total).toBe(3);
    expect(first.items.map((row) => row.id)).toEqual(ids.slice(0, 2));
    await repo.removeScan(ids[1]);
    const query = parseDiscoveryQuery(new URLSearchParams({ cursor: first.nextCursor! }))!;
    const last = await repo.list("scans", query);
    expect(last.items.map((row) => row.id)).toEqual(ids.slice(2));
    expect(last.nextCursor).toBeNull();
    expect((await repo.list("scans", { limit: 20, q: "a_b" })).items).toHaveLength(2);
    expect((await repo.list("scans", { limit: 20, q: "e_ho" })).items).toHaveLength(0);
  });

  test("library items deduplicate concurrent saves, preserve microseconds and paginate independently", async () => {
    const { repo, album, scan, service } = await fixture();
    const other = await fixture();
    await scan();
    await scan(other.album.id);
    const results = await Promise.all(Array.from({ length: 5 }, () => repo.save(album.id)));
    expect(results.filter((item) => item.created)).toHaveLength(1);
    expect(new Set(results.map((item) => item.row.id)).size).toBe(1);
    const second = await repo.save(other.album.id);
    await db.execute(sql`update library_items set saved_at = '2026-01-01 01:01:01.123456+00' where id = ${second.row.id}`);
    await db.execute(sql`update library_items set saved_at = '2026-01-01 01:01:01.123455+00' where id = ${results[0].row.id}`);
    const first = await repo.list("library", { limit: 1, q: "echo" });
    expect(first.items[0].id).toBe(second.row.id);
    const page = await repo.list("library", parseDiscoveryQuery(new URLSearchParams({ cursor: first.nextCursor! }))!);
    expect(page.items.map((item) => item.albumId)).toEqual([album.id]);
    const updated = await repo.updateStatus(second.row.id, "have");
    expect(updated.updatedAt.getTime()).toBeGreaterThanOrEqual(second.row.updatedAt.getTime());
    expect((await service.read(other.album.id))?.libraryStatus).toBe("have");
    expect((await repo.save(other.album.id, "want")).row.status).toBe("have");
    const have = await repo.list("library", { limit: 1, status: "have", q: "echo" });
    expect(have).toEqual({ items: [{ ...first.items[0], status: "have" }], nextCursor: null });
    const want = await repo.list("library", { limit: 1, status: "want", total: "1" });
    expect(want.total).toBe(1);
    expect(want.items.map(item => item.albumId)).toEqual([album.id]);
    await repo.removeLibraryItem(second.row.id);
    expect((await repo.list("scans", { limit: 20 })).items).toHaveLength(2);
    expect(await service.read(other.album.id)).toMatchObject({ hasScan: true, libraryItemId: null });
  });

  test("another account cannot follow IDs, save a private scan or remove records", async () => {
    const a = await fixture();
    const b = await fixture();
    const id = await a.scan();
    const saved = await a.repo.save(a.album.id);
    await b.scan(a.album.id, false);
    expect(await b.service.read(a.album.id)).toBeNull();
    await expect(b.repo.save(a.album.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.repo.removeScan(id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.repo.updateStatus(saved.row.id, "have")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(b.repo.removeLibraryItem(saved.row.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const kind of ["library", "scans"] as const) {
      expect((await b.repo.list(kind, { limit: 20 })).items).toEqual([]);
      expect((await a.repo.list(kind, { limit: 20 })).items).toHaveLength(1);
    }
  });

  test("saved album keeps its cached interpretation after the final scan is removed", async () => {
    const { repo, owner, service, album, scan } = await fixture();
    const id = await scan();
    const saved = await repo.save(album.id);
    await db.insert(userSettings).values({ userId: owner.id, preferredProvider: "openai", billingMode: "byok" });
    await db.insert(albumInsights).values({ userId: owner.id, albumId: album.id, summary: "Quiet",
      provider: "openai", model: "test-model", promptVersion: "enrich_v1" });
    await repo.removeScan(id);
    expect(await service.read(album.id)).toMatchObject({
      hasScan: false, libraryItemId: saved.row.id, links: album.links, insights: { summary: "Quiet" },
    });
    expect((await repo.save(album.id)).created).toBe(false);
    await expect(service.generate(album.id, randomUUID())).rejects.toMatchObject({ code: "SCAN_REQUIRED" });
    await repo.removeLibraryItem(saved.row.id);
    expect(await service.read(album.id)).toBeNull();
    await expect(repo.save(album.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("deleting an owned scan detaches usage but retains distinct daily hosted quota and costs", async () => {
    const { repo, owner, scan } = await fixture();
    const scanId = await scan();
    const ai = aiRepository(db, owner);
    const entry = { scanId, provider: "openai", model: "test", operation: "identify", billingMode: "hosted" } as const;
    const limits = { limit: 1, budget: 1000, reserve: 1 };
    const requestId = randomUUID();
    await ai.reserve({ ...entry, requestId }, limits);
    await ai.reserve({ ...entry, requestId: randomUUID(), operation: "enrich" }, limits);
    await ai.reserve({ ...entry, requestId: randomUUID(), billingMode: "byok" }, limits);
    await db.insert(aiUsage).values({ ...entry, userId: owner.id, requestId: randomUUID(), status: "failed",
      createdAt: new Date("2024-01-01T00:00:00Z") });
    expect((await ai.allowance(limits)).used).toBe(1);
    await repo.removeScan(scanId);
    await ai.finish(requestId, "succeeded", { inputTokens: 10 });
    const rows = await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id));
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => !row.scanId && row.detachedQuotaId !== scanId)).toBe(true);
    expect(rows.find((row) => row.billingMode === "byok")?.detachedQuotaId).toBeNull();
    const hosted = rows.filter((row) => row.billingMode === "hosted");
    expect(hosted.every((row) => !!row.detachedQuotaId)).toBe(true);
    expect(new Set(hosted.map((row) => row.detachedQuotaId)).size).toBe(2);
    expect(hosted.find((row) => row.requestId === requestId)).toMatchObject({ inputTokens: 10, reservedCost: "0.000001" });
    expect((await ai.allowance(limits)).used).toBe(1);
    await expect(ai.reserve({ ...entry, scanId: await scan(), requestId: randomUUID() }, limits))
      .rejects.toMatchObject({ code: "QUOTA" });
  });
}
