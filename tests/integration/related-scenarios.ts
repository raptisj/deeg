import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { aiUsage, albumInsights, albums, libraryItems, scans, userSettings } from "../../src/db/schema/app";
import { user } from "../../src/db/schema/auth";
import { readAIConfig } from "../../src/server/ai/config";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { discoveryRepository } from "../../src/server/repositories/discovery";
import { tagSuggestions } from "../../src/server/repositories/insights";
import { insightTags, dictionary } from "../../src/db/schema/app";
import { albumService } from "../../src/server/services/albums";

export function relatedScenarios(db: NodePgDatabase) {
  async function fixture() {
    const owner = { id: randomUUID() };
    await db.insert(user).values({ ...owner, name: "Test", email: owner.id + "@example.com" });
    await db.insert(userSettings).values({ userId: owner.id, preferredProvider: "openai", billingMode: "byok" });
    const factory = vi.fn(() => { throw new Error("Unexpected provider call"); });
    const service = albumService(db, owner, readAIConfig(process.env), factory);
    const repo = discoveryRepository(db, owner);
    async function create(title: string) {
      return (await metadataRepository(db).save({
        musicbrainzId: randomUUID(), artist: "Example", title, firstReleaseDate: "1986",
      }, new Date())).id;
    }
    async function scan(albumId: string, year = 2022, completed = true) {
      const [row] = await db.insert(scans).values({
        userId: owner.id, albumId, status: completed ? "completed" : "failed",
        scannedAt: completed ? new Date(Date.UTC(year, 1, 1)) : null, idempotencyKey: randomUUID(),
      }).returning();
      return row.id;
    }
    async function enrich(albumId: string, changes: Partial<typeof albumInsights.$inferInsert> = {}) {
      await db.insert(albumInsights).values({
        albumId, userId: owner.id, summary: "Private summary", genres: ["soul"], moods: ["warm"],
        provider: "openai", model: "test-model", promptVersion: "enrich_v1", ...changes,
      });
    }
    return { owner, service, repo, factory, create, scan, enrich };
  }

  test("aliases share IDs and private edits affect both sides of matching until restored", async () => {
    const a = await fixture();
    const b = await fixture();
    const target = await a.create("Target");
    const prior = await a.create("Prior");
    await a.scan(target);
    await a.scan(prior);
    await a.enrich(target, { genres: ["Shoe gaze", "SHOE-GAZE"] });
    await a.enrich(prior, { genres: [], subgenres: ["shoegaze"] });
    const tags = await db.select({ id: dictionary.id, field: insightTags.field }).from(insightTags)
      .innerJoin(dictionary, eq(dictionary.id, insightTags.tagId))
      .innerJoin(albumInsights, eq(albumInsights.id, insightTags.insightId))
      .where(eq(albumInsights.userId, a.owner.id));
    const genres = tags.filter(t => t.field.endsWith("genres"));
    expect(genres).toHaveLength(2);
    expect(genres[0].id).toBe(genres[1].id);
    const original = (await a.service.read(target))!.insights!;
    expect(original.genres).toEqual(["shoegaze"]);
    expect((await a.service.related(target)).items).toHaveLength(1);
    const change = { revision: original.revision, personal: {
      summary: "My version", context: "Personal notes", genres: ["Dream-Pop", "dreampop"],
      subgenres: [], moods: ["private mood"], characteristics: [], instrumentation: ["synth"],
    } };
    await expect(b.service.edit(target, change)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await b.scan(target);
    await b.enrich(target);
    await expect(b.service.edit(target, change)).rejects.toMatchObject({ code: "INSIGHTS_CHANGED" });
    await expect(a.service.edit(target, { ...change, userId: b.owner.id })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const edited = await a.service.edit(target, change);
    expect(edited).toMatchObject({ summary: "My version", genres: ["dream pop"], instrumentation: ["synthesizer"],
      original: { summary: "Private summary", genres: ["Shoe gaze", "SHOE-GAZE"] } });
    expect((await a.service.read(target))?.insights).toEqual(edited);
    expect((await b.service.read(target))?.insights?.genres).toEqual(["soul"]);
    expect((await tagSuggestions(db, a.owner)).map(t => t.name)).toContain("private mood");
    expect((await tagSuggestions(db, b.owner)).map(t => t.name)).not.toContain("private mood");
    await expect(a.service.edit(target, change)).rejects.toMatchObject({ code: "INSIGHTS_CHANGED" });
    expect((await a.service.related(target)).items).toHaveLength(0);
    expect((await a.service.related(prior)).items).toHaveLength(0);
    const restored = await a.service.edit(target, { revision: edited.revision, personal: null });
    expect(restored).toEqual({ ...original, revision: expect.any(String) });
    expect((await a.service.related(prior)).items).toHaveLength(1);
    expect(a.factory).not.toHaveBeenCalled();
  });

  test("combines owned scans and library items, uses latest activity and respects removal", async () => {
    const { owner, service, repo, factory, create, scan, enrich } = await fixture();
    const target = await create("Target");
    await scan(target);
    await repo.save(target);
    const prior = await create("Twice scanned");
    const first = await scan(prior);
    const latest = await scan(prior, 2025);
    const mark = await repo.save(prior);
    await enrich(prior);
    expect(await service.related(target)).toEqual({ items: [] });
    await enrich(target);
    expect((await service.related(target)).items).toMatchObject([{
      albumId: prior, scannedAt: "2025-02-01T00:00:00.000000Z", savedAt: expect.any(String),
      sharedTags: expect.arrayContaining([{ category: "mood", name: "warm" }]),
    }]);
    await repo.removeScan(latest);
    await repo.removeScan(first);
    expect((await service.related(target)).items).toMatchObject([{ albumId: prior, scannedAt: null }]);
    await repo.removeLibraryItem(mark.row.id);
    expect(await service.related(target)).toEqual({ items: [] });
    expect(factory).not.toHaveBeenCalled();
    expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id))).toHaveLength(0);
  });

  test("foreign ownership, cache versions, corrupt insights and unverified albums never create matches", async () => {
    const a = await fixture();
    const b = await fixture();
    const target = await a.create("Target");
    await a.scan(target);
    await a.enrich(target);
    await expect(b.service.related(target)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const candidate = await b.create("Private");
    await b.scan(candidate);
    await b.repo.save(candidate);
    await b.enrich(candidate);
    await a.enrich(candidate);
    await a.scan(candidate, 2022, false);
    const missing = await a.create("Foreign insight only");
    await a.scan(missing);
    await b.enrich(missing);
    for (const fields of [{ model: "other" }, { promptVersion: "old" }, { provider: "gemini" as const },
      { userId: null }, { summary: "" }, { moods: [] }]) {
      const unusable = await a.create("Unusable");
      await a.scan(unusable);
      await a.enrich(unusable, fields);
    }
    const invalid = await a.create("Bad source");
    await a.scan(invalid);
    await a.enrich(invalid);
    await db.update(albums).set({ provenance: {} }).where(eq(albums.id, invalid));
    expect(await a.service.related(target)).toEqual({ items: [] });
  });

  test("library-only target finds older scans beyond the first history page", async () => {
    const { owner, service, create, scan, enrich } = await fixture();
    const target = await create("Saved");
    await db.insert(libraryItems).values({ userId: owner.id, albumId: target });
    await enrich(target);
    const best = await create("Oldest");
    await scan(best, 1999);
    await enrich(best);
    const recent = await create("Recent");
    for (let i = 0; i < 21; i++) await scan(recent, 2000 + i);
    await enrich(recent, { moods: ["cold"] });
    const result = await service.related(target);
    expect(result.items.map((row) => row.albumId)).toEqual([best]);
    expect(JSON.stringify(result)).not.toContain("Private summary");
  });
}
