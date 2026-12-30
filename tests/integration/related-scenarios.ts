import { publicDiscoverRepository } from "../../src/server/repositories/public-discover";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { aiUsage, albumInsights, albums, libraryItems, scans, userSettings } from "../../src/db/schema/app";
import { user } from "../../src/db/schema/auth";
import { readAIConfig } from "../../src/server/ai/config";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { discoveryRepository } from "../../src/server/repositories/discovery";
import { tagSuggestions } from "../../src/server/repositories/vocabulary";
import { labelsFor, scoringProfiles } from "../../src/server/repositories/insight-scoring";
import { insightRepository } from "../../src/server/repositories/insights";
import { insightTags, insightVocabulary, dictionary } from "../../src/db/schema/app";
import { checkProvisional } from "../../src/server/services/provisional";
import { metadataService } from "../../src/server/services/metadata";
import { albumService } from "../../src/server/services/albums";

export function relatedScenarios(db: NodePgDatabase) {
  async function option(category: string, q: string) {
    const { items } = await tagSuggestions(db, new URLSearchParams({ category, q }));
    return items.find(item => item.label.toLowerCase() === q.toLowerCase())!.id;
  }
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

  test("search covers the entire active catalogue and hides historical labels", async () => {
    const a = await fixture();
    const id = await a.create("Search");
    await a.scan(id);
    await a.enrich(id, { moods: ["unique private secret"] });
    const search = (params: string) => tagSuggestions(db, new URLSearchParams(params));
    expect((await search("category=moods&q=private+secret")).items).toEqual([]);
    const first = await search("category=genres");
    expect(first.items).toHaveLength(20);
    expect(first.next).toBe(20);
    const later = await search("category=genres&offset=2100");
    expect(later.items).toHaveLength(20);
    expect(later.items.some(tag => first.items.some(other => other.id === tag.id))).toBe(false);
    const alias = await search("category=subgenres&q=shoe+gaze");
    expect(alias.items).toContainEqual({ id: await option("genres", "shoegaze"), label: "shoegaze" });
    for (const query of ["", "category=other", "category=moods&offset=-1", "category=moods&q=x&q=y",
      "category=moods&userId=x", "category=moods&q=" + "a".repeat(81)]) {
      await expect(search(query)).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
  });

  test("reject wrong-category, unknown, retired, duplicate and excessive IDs atomically", async () => {
    const a = await fixture();
    const id = await a.create("Validation");
    await a.scan(id);
    await a.enrich(id);
    const original = (await a.service.read(id))!.insights!;
    const warm = await option("moods", "Warm");
    const [retired] = await db.insert(dictionary).values({ category: "moods", name: "retired test",
      vocabularyLabel: "Retired test", vocabularyKey: randomUUID(), active: false, provenance: "deeg-curated" }).returning();
    const before = await db.$count(dictionary);
    for (const moods of [["private text"], [warm, randomUUID()], [retired.id], [warm, warm],
      [await option("genres", "rock")], Array.from({ length: 6 }, () => randomUUID())]) {
      await expect(a.service.edit(id, { revision: original.revision, changes: { summary: "Rejected", moods } }))
        .rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
    await expect(a.service.edit(id, { revision: original.revision, personal: original }))
      .rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await a.service.read(id))?.insights).toEqual(original);
    expect(await db.$count(dictionary)).toBe(before);
    expect(a.factory).not.toHaveBeenCalled();
  });

  test("a prompt upgrade reuses v1, prefers personal edits, and restores to the current prompt", async () => {
    const a = await fixture();
    const id = await a.create("Existing");
    const prior = await a.create("Prior");
    await a.scan(id);
    await a.scan(prior);
    await a.enrich(id);
    await a.enrich(prior);
    const old = await a.service.generate(id, "automatic");
    expect(old.promptVersion).toBe("enrich_v1");
    const edited = await a.service.edit(id, { revision: old.revision, changes: { summary: "Mine" } });
    await a.enrich(id, { promptVersion: "enrich_v2", summary: "Current", createdAt: new Date(1) });
    await a.enrich(prior, { promptVersion: "enrich_v2", summary: "Current prior" });
    expect((await a.service.read(id))?.insights).toEqual(edited);
    expect(await a.service.generate(id, randomUUID())).toEqual(edited);
    expect((await a.service.related(id)).items.map(item => item.albumId)).toEqual([prior]);
    const restored = await a.service.edit(id, { revision: edited.revision, personal: null });
    expect(restored).toMatchObject({ summary: "Current", promptVersion: "enrich_v2" });
    await expect(a.service.edit(id, { revision: edited.revision, changes: { moods: [] } }))
      .rejects.toMatchObject({ code: "INSIGHTS_CHANGED" });
    const rows = await db.select().from(albumInsights).where(eq(albumInsights.albumId, id));
    expect(rows).toHaveLength(2);
    expect(rows.every(row => row.personal === null)).toBe(true);
    expect(a.factory).not.toHaveBeenCalled();
    expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, a.owner.id))).toHaveLength(0);
  });

  test("compatible history uses newest then stable ID within the owner's provider and model", async () => {
    const a = await fixture();
    const id = await a.create("History");
    await a.scan(id);
    const ids = [randomUUID(), randomUUID()].sort();
    await a.enrich(id, { id: ids[1], promptVersion: "previous", createdAt: new Date(1000) });
    await a.enrich(id, { id: ids[0], promptVersion: "older", createdAt: new Date(1000) });
    await a.enrich(id, { promptVersion: "oldest", createdAt: new Date(1) });
    await a.enrich(id, { promptVersion: "unreviewed" });
    const repo = insightRepository(db, a.owner, "current", ["older", "oldest", "previous"]);
    const version = { provider: "openai" as const, model: "test-model", promptVersion: "current" };
    expect((await repo.read(id, version))?.display.promptVersion).toBe("older");
    expect(await repo.read(id, { ...version, provider: "gemini" })).toBeNull();
    expect(await repo.read(id, { ...version, model: "other" })).toBeNull();
    expect(await insightRepository(db, { id: randomUUID() }, "older").read(id, version)).toBeNull();
  });

  test("partial edits preserve 12 raw values, reject over-limit replacements, clear and restore", async () => {
    const a = await fixture();
    const id = await a.create("Legacy");
    await a.scan(id);
    const moods = Array.from({ length: 12 }, (_, i) => "Private " + i);
    await a.enrich(id, { moods, instrumentation: ["Drums", "Drum kit"] });
    const original = (await a.service.read(id))!.insights!;
    expect(original.savedTags?.moods).toEqual(moods);
    for (const changes of [{ moods: moods.slice(0, 6), summary: "Rejected" }, {}, { userId: a.owner.id }]) {
      await expect(a.service.edit(id, { revision: original.revision, changes })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
    const edited = await a.service.edit(id, { revision: original.revision, changes: { summary: "Prose only" } });
    expect(edited.original?.summary).toBe(original.summary);
    const [row] = await db.select().from(albumInsights).where(eq(albumInsights.albumId, id));
    expect(row.personal).toMatchObject({ moods, instrumentation: ["Drums", "Drum kit"], summary: "Prose only" });
    expect(row.moods).toEqual(moods);
    expect(row.createdAt.toISOString()).toBe(original.createdAt);
    const five = await a.service.edit(id, { revision: edited.revision, changes: { moods: await Promise.all(["fun","warm","dreamy","tense","joyful"].map(q => option("moods", q))) } });
    expect(five.moods).toHaveLength(5);
    const cleared = await a.service.edit(id, { revision: five.revision, changes: { moods: [] } });
    expect(cleared.moods).toEqual([]);
    const restored = await a.service.edit(id, { revision: cleared.revision, personal: null });
    expect(restored.savedTags?.moods).toEqual(moods);
    expect(a.factory).not.toHaveBeenCalled();
  });

  test("all five sections score backfilled keys and fall back safely after invalidation", async () => {
    const a = await fixture();
    const id = await a.create("Projection");
    await a.scan(id);
    const moods = ["Unknown mood", "Joy", "Joyful", "Fun", "Warmth", "Dreamlike", "Tense", "Epic"];
    await a.enrich(id, { moods, genres: ["soul"], subgenres: ["jazz"], instrumentation: ["Drums"],
      characteristics: ["Syncopation"] });
    const [row] = await db.select().from(albumInsights).where(eq(albumInsights.albumId, id));
    const repo = insightRepository(db, a.owner, "enrich_v1");
    const profile = async () => (await repo.read(id, row))!;
    const expected = { genres: ["soul"], subgenres: ["jazz"], moods: ["Joyful", "Fun", "Warm", "Dreamy", "Tense"],
      instrumentation: ["Drum kit"], characteristics: ["Syncopated"] };
    expect((await scoringProfiles(db, [await profile()])).map(labelsFor)).toEqual([expected]);
    const keys = async (name: string) => (await db.select().from(dictionary).where(eq(dictionary.name, name)))[0].vocabularyKey!;
    const mapped = { genres: [await keys("soul")], subgenres: [await keys("jazz")], moods: ["warm"],
      instrumentation: ["drum-kit"], characteristics: ["syncopated"] };
    const match = eq(insightVocabulary.insightId, row.id);
    await db.insert(insightVocabulary).values({ insightId: row.id, revision: row.revision, version: "0.2.0",
      ai: mapped, genreOverride: "none" });
    expect((await scoringProfiles(db, [await profile()])).map(labelsFor)).toEqual([{ ...expected, moods: ["Warm"] }]);
    await db.update(insightVocabulary).set({ revision: randomUUID() }).where(match);
    expect((await scoringProfiles(db, [await profile()])).map(labelsFor)).toEqual([expected]);
    await db.update(insightVocabulary).set({ revision: row.revision, ai: {} }).where(match);
    expect((await scoringProfiles(db, [await profile()])).map(labelsFor)).toEqual([expected]);
    const saved = await a.service.generate(id, "automatic");
    const edited = await a.service.edit(id, { revision: saved.revision, changes: { moods: [await option("moods", "Joyful")] } });
    expect((await profile()).mapped).toBeUndefined();
    expect((await scoringProfiles(db, [await profile()])).map(labelsFor)).toEqual([{ ...expected, moods: ["Joyful"] }]);
    await db.insert(insightVocabulary).values({ insightId: row.id, revision: edited.revision, version: "0.2.0",
      ai: mapped, personal: { ...mapped, moods: [] }, genreOverride: "none" });
    expect((await scoringProfiles(db, [await profile()])).map(labelsFor)).toEqual([{ ...expected, moods: [] }]);
    expect(a.factory).not.toHaveBeenCalled();
    expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, a.owner.id))).toHaveLength(0);
  });

  test("invalid saved content cannot trigger a paid replacement", async () => {
    const a = await fixture();
    const id = await a.create("Damaged");
    await a.scan(id);
    await a.enrich(id, { summary: "" });
    await expect(a.service.generate(id, "automatic")).rejects.toMatchObject({ code: "UNAVAILABLE" });
    expect(a.factory).not.toHaveBeenCalled();
    expect(await db.select().from(aiUsage).where(eq(aiUsage.userId, a.owner.id))).toHaveLength(0);
  });

  test("two private albums converge before the next external check and retain independent genre choices", async () => {
    const a = await fixture(), b = await fixture();
    const group = { artist: "Example Trio", title: "Café " + randomUUID(), firstReleaseDate: "2023-02", musicbrainzId: randomUUID() };
    const [first, second] = await db.insert(albums).values([a, b].map(({ owner }, index) => ({
      title: index ? group.title.toUpperCase().normalize("NFD") : group.title,
      artistCredit: index ? "Example   Trio" : group.artist, firstReleaseDate: "2023",
      provisionalOwner: owner.id, metadata: {}, provenance: { source: "user" }, fetchedAt: new Date(),
      verifyAfter: new Date(index ? Date.now() + 7 * 86400000 : 0),
    }))).returning();
    for (const [account, row, genre] of [[a, first, "rock"], [b, second, "soul"]] as const) {
      await account.scan(row.id);
      await account.enrich(row.id, { promptVersion: "provisional_v1" });
      const revision = (await account.service.read(row.id))!.insights!.revision;
      await account.service.edit(row.id, { revision, changes: { genres: [await option("genres", genre)] } });
    }
    const search = vi.fn().mockResolvedValue([group]);
    const lookup = vi.fn().mockResolvedValue(group);
    const metadata = metadataService(metadataRepository(db), { search, lookup });
    const check = () => checkProvisional(db, b.owner, second.id, {}, metadata);
    expect(await check()).toEqual({ albumId: second.id });
    expect(search).not.toHaveBeenCalled();
    const { albumId } = await checkProvisional(db, a.owner, first.id, {}, metadata);
    expect(albumId).not.toBe(first.id);
    expect(await b.service.read(albumId)).toBeNull();
    expect(await check()).toEqual({ albumId });
    expect(search).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledTimes(1);
    const mine = (await a.service.read(albumId))!.insights!;
    expect(mine).toMatchObject({ genreSource: "personal", genres: ["rock"] });
    const theirs = (await b.service.read(albumId))!.insights!;
    expect(theirs).toMatchObject({ genreSource: "personal", genres: ["soul"] });
    await a.service.edit(albumId, { revision: mine.revision, personal: null });
    expect((await b.service.read(albumId))!.insights).toEqual(theirs);
  });

  test("release-group genres drive both sides of sound matching and respect private edits", async () => {
    const a = await fixture(), b = await fixture();
    const repo = metadataRepository(db);
    const ids = Array.from({ length: 8 }, () => randomUUID()).sort();
    const labels = ids.map((_, i) => "fixture genre " + i);
    await db.insert(dictionary).values(ids.map((key, i) => ({
      category: "genres" as const, name: labels[i], vocabularyLabel: labels[i],
      vocabularyKey: key, active: i !== 7, provenance: "musicbrainz",
    })));
    const group = { musicbrainzId: randomUUID(), title: "Test", artist: "Music", firstReleaseDate: "1980" };
    const genres = ids.map((id, i) => ({ id, count: [2, 2, 2, 2, 2, 6, 0, 100][i] })).reverse();
    genres.push({ id: randomUUID(), count: 500 });
    const album = await repo.save({ ...group, genres }, new Date());
    const other = await repo.save({ ...group, musicbrainzId: randomUUID(), genres }, new Date());
    const catalog = publicDiscoverRepository(db);
    const publicAlbum = () => catalog.album(group.musicbrainzId);
    expect((await publicAlbum())?.genres).toEqual([labels[5], ...labels.slice(0, 4)]);
    await a.scan(album.id);
    await a.scan(other.id);
    await a.enrich(album.id, { subgenres: ["legacy"] });
    await a.enrich(other.id, { genres: ["ambient"] });
    expect(await b.service.read(album.id)).toBeNull();
    await b.scan(album.id);
    await b.enrich(album.id);
    const first = (await a.service.read(album.id))!.insights!;
    expect(first).toMatchObject({ genreSource: "musicbrainz", genres: [labels[5], ...labels.slice(0, 4)],
      subgenres: [], aiClassification: { genres: ["soul"], subgenres: ["legacy"] } });
    expect((await a.service.related(album.id)).items).toHaveLength(1);
    const refresh = (genres: { id: string; count: number }[]) => repo.save({ ...group, genres }, new Date());
    await refresh([{ id: ids[1], count: 3 }]);
    const edited = await a.service.edit(album.id, { revision: first.revision, changes: { summary: "Private" } });
    expect(edited).toMatchObject({ genreSource: "musicbrainz", genres: [labels[1]], summary: "Private" });
    const [stored] = await db.select().from(albumInsights).where(eq(albumInsights.revision, edited.revision));
    expect(stored.personal).toMatchObject({ genres: ["soul"], subgenres: ["legacy"] });
    const clear = await a.service.edit(album.id, { revision: edited.revision, changes: { genres: [], subgenres: [] } });
    expect(clear).toMatchObject({ genreSource: "personal", genres: [], subgenres: [] });
    expect((await a.service.related(other.id)).items).toHaveLength(0);
    expect((await b.service.read(album.id))?.insights?.genres).toEqual([labels[1]]);
    const changed = await a.service.edit(album.id, { revision: clear.revision, changes: { genres: [await option("genres", "rock")] } });
    expect(changed).toMatchObject({ genreSource: "personal", genres: ["rock"] });
    const published = await publicAlbum();
    expect(published?.genres).toEqual([labels[1]]);
    expect(JSON.stringify(published)).not.toMatch(/Private|rock|soul|legacy/);
    const restored = await a.service.edit(album.id, { revision: changed.revision, personal: null });
    expect(restored).toMatchObject({ genreSource: "musicbrainz", genres: [labels[1]] });
    await refresh([{ id: ids[6], count: -1 }, { id: ids[7], count: 100 }]);
    expect((await publicAlbum())?.genres).toEqual([]);
    expect((await a.service.read(album.id))?.insights).toMatchObject({
      genreSource: "ai", genres: ["soul"], subgenres: [], savedTags: { subgenres: ["legacy"] },
    });
    const unmapped = await a.create("Unmapped");
    await a.scan(unmapped);
    await a.enrich(unmapped, { genres: ["legacy"] });
    expect((await a.service.related(album.id)).items).toHaveLength(0);
    expect(a.factory).not.toHaveBeenCalled();
    expect(b.factory).not.toHaveBeenCalled();
  });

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
    const change = { revision: original.revision, changes: {
      summary: "My version", context: "Personal notes", genres: [await option("genres", "dream pop")],
      subgenres: [], moods: [await option("moods", "Fun")], characteristics: [],
      instrumentation: [await option("instrumentation", "Synthesizer")],
    } };
    await expect(b.service.edit(target, change)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await b.scan(target);
    await b.enrich(target);
    await expect(b.service.edit(target, change)).rejects.toMatchObject({ code: "INSIGHTS_CHANGED" });
    await expect(a.service.edit(target, { ...change, userId: b.owner.id })).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const edited = await a.service.edit(target, change);
    expect(edited).toMatchObject({ summary: "My version", genres: ["dream pop"], instrumentation: ["Synthesizer"],
      original: { summary: "Private summary", genres: ["Shoe gaze", "SHOE-GAZE"] } });
    expect((await a.service.read(target))?.insights).toEqual(edited);
    expect((await b.service.read(target))?.insights?.genres).toEqual(["soul"]);
    await expect(a.service.edit(target, change)).rejects.toMatchObject({ code: "INSIGHTS_CHANGED" });
    expect((await a.service.related(target)).items).toHaveLength(0);
    expect((await a.service.related(prior)).items).toHaveLength(0);
    const restored = await a.service.edit(target, { revision: edited.revision, personal: null });
    expect(restored).toEqual({ ...original, revision: expect.any(String) });
    expect((await a.service.related(prior)).items).toHaveLength(1);
    expect(a.factory).not.toHaveBeenCalled();
  });

  test("verified searches participate in related discoveries without a Library save", async () => {
    const { repo, service, create, scan, enrich } = await fixture();
    const target = await create("Target");
    await scan(target);
    await enrich(target);
    const title = randomUUID();
    const prior = await create(title);
    const [match] = await repo.catalogue({ q: title });
    await repo.recordSearch(match, randomUUID());
    await enrich(prior);
    expect((await service.related(target)).items).toMatchObject([{ albumId: prior }]);
    expect((await service.related(prior)).items).toMatchObject([{ albumId: target }]);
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
      sharedTags: expect.arrayContaining([{ category: "mood", name: "Warm" }]),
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
