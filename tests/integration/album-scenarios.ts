import { createHash, randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { aiUsage, albumInsights, albums, scans } from "../../src/db/schema/app";
import { user } from "../../src/db/schema/auth";
import { readAIConfig } from "../../src/server/ai/config";
import type { AIProvider } from "../../src/server/ai/contracts";
import { AIError } from "../../src/server/ai/errors";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { discoveryRepository } from "../../src/server/repositories/discovery";
import { aiService } from "../../src/server/services/ai";
import { albumArtwork } from "../../src/server/services/artwork";
import { checkProvisional } from "../../src/server/services/provisional";
import { metadataService } from "../../src/server/services/metadata";
import { albumService } from "../../src/server/services/albums";

const config = readAIConfig(process.env);
const output = {
  provider: "openai" as const, model: "test-model", promptVersion: "enrich_v2", usage: { inputTokens: 10 },
  data: { summary: "Loose, syncopated grooves.", context: null, genres: ["funk"],
    subgenres: [], moods: [], instrumentation: ["Bass guitar"], characteristics: [] },
};

export function albumScenarios(db: NodePgDatabase) {
  async function fixture() {
    const owner = { id: randomUUID() };
    await db.insert(user).values({ ...owner, name: "Test", email: owner.id + "@example.com" });
    const album = await metadataRepository(db).save({
      title: "Test", artist: "Example", firstReleaseDate: null, musicbrainzId: randomUUID(),
    }, new Date());
    const client = {
      validateCredentials: async () => true,
      identifyAlbum: vi.fn<AIProvider["identifyAlbum"]>(),
      enrichAlbum: vi.fn<AIProvider["enrichAlbum"]>().mockResolvedValue(output),
    };
    const ai = aiService(db, owner, config, () => client);
    await ai.save({ provider: "openai", apiKey: randomUUID() });
    await ai.configure({ preferredProvider: "openai", billingMode: "byok" });
    const service = albumService(db, owner, config, () => client);
    async function confirm(albumId = album.id) {
      const [row] = await db.insert(scans).values({
        albumId, status: "completed", userId: owner.id, scannedAt: new Date(), idempotencyKey: randomUUID(),
      }).returning();
      return row.id;
    }
    return { service, owner, album, client, confirm, ai };
  }

  test.each([false, true])("private insights survive verification and refresh only on request, edited=%s", async edited => {
    const { owner, service, album, client, confirm } = await fixture();
    const [privateAlbum] = await db.insert(albums).values({
      title: album.title, artistCredit: album.artist, provisionalOwner: owner.id,
      provenance: { source: "user" }, metadata: {}, fetchedAt: new Date(), verifyAfter: new Date(0),
    }).returning();
    const id = privateAlbum.id;
    await confirm(id);
    const other = await fixture();
    expect(await other.service.read(id)).toBeNull();
    await expect(other.service.generate(id, "automatic")).rejects.toMatchObject({ code: "NOT_FOUND" });
    const first = await service.generate(id, "automatic");
    expect(first.promptVersion).toBe("provisional_v1");
    expect(client.enrichAlbum.mock.calls[0][0]).toMatchObject({ musicbrainzReleaseGroupId: null });
    if (edited) await service.edit(id, { revision: first.revision, changes: { summary: "My notes" } });
    const match = { title: album.title, artist: album.artist, firstReleaseDate: null, musicbrainzId: album.musicbrainzId };
    const metadata = metadataService(metadataRepository(db), {
      search: vi.fn().mockResolvedValue([match]), lookup: vi.fn().mockResolvedValue(match),
    });
    expect(await checkProvisional(db, owner, id, {}, metadata)).toEqual({ albumId: album.id });
    expect(await service.read(id)).toBeNull();
    expect((await service.generate(album.id, "automatic")).summary).toBe(edited ? "My notes" : output.data.summary);
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    const cached = await service.generate(album.id, randomUUID());
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    if (edited) await expect(service.generate(album.id, randomUUID(), cached.revision))
      .rejects.toMatchObject({ code: "INSIGHTS_CHANGED" });
    const refreshed = edited ? cached : await service.generate(album.id, randomUUID(), cached.revision);
    expect(refreshed.promptVersion).toBe(edited ? "provisional_v1" : "enrich_v2");
    expect(client.enrichAlbum).toHaveBeenCalledTimes(edited ? 1 : 2);
  });

  test("cover lookups are opt-in, shared, refreshable and respect suppression", async () => {
    const { album } = await fixture();
    const group = album.musicbrainzId;
    const url = "https://coverartarchive.org/release-group/" + group + "/front-500";
    const probe = vi.fn<() => Promise<"available" | "missing" | null>>().mockResolvedValue("available");
    const lookup = () => albumArtwork(db, group, probe);
    const match = eq(albums.id, album.id);
    const read = async () => (await db.select().from(albums).where(match))[0];
    try {
      vi.stubEnv("COVER_ART_ENABLED", "false");
      expect(await lookup()).toBeNull();
      expect(probe).not.toHaveBeenCalled();
      expect(await read()).toMatchObject({ artworkStatus: "unknown", artworkCheckedAt: null });
      vi.stubEnv("COVER_ART_ENABLED", "true");
      expect(await Promise.all([lookup(), lookup()])).toEqual([url, url]);
      expect(await lookup()).toBe(url);
      expect(probe).toHaveBeenCalledTimes(1);
      expect(await read()).toMatchObject({ artworkSource: "cover-art-archive", artworkStatus: "available", artworkUrl: url });
      await db.update(albums).set({ artworkCheckedAt: new Date(0) }).where(match);
      probe.mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(null).mockResolvedValueOnce("missing");
      expect(await lookup()).toBeNull();
      expect(await lookup()).toBeNull();
      expect(await read()).toMatchObject({ artworkStatus: "available", artworkCheckedAt: new Date(0) });
      expect(await lookup()).toBeNull();
      expect(await lookup()).toBeNull();
      expect(await read()).toMatchObject({ artworkStatus: "missing", artworkUrl: null });
      await db.update(albums).set({
        artworkStatus: "suppressed", artworkSource: null, artworkCheckedAt: null,
      }).where(match);
      expect(await lookup()).toBeNull();
      expect(probe).toHaveBeenCalledTimes(4);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("album details and generation require owned confirmation and valid provenance", async () => {
    const a = await fixture();
    const b = await fixture();
    await a.confirm();
    await db.insert(scans).values({
      albumId: a.album.id, status: "failed", userId: b.owner.id, idempotencyKey: randomUUID(),
    });
    expect(await b.service.read(a.album.id)).toBeNull();
    await expect(b.service.generate(a.album.id, randomUUID())).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(b.client.enrichAlbum).not.toHaveBeenCalled();
    await db.update(albums).set({ provenance: {} }).where(eq(albums.id, a.album.id));
    expect(await a.service.read(a.album.id)).toBeNull();
    await expect(a.service.generate(a.album.id, randomUUID())).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  test("pausing enrichment blocks automatic and manual reservations but keeps cache hits", async () => {
    const { owner, service, album, client, confirm } = await fixture();
    await confirm();
    try {
      vi.stubEnv("AI_ENRICHMENT_PAUSED", "true");
      for (const key of ["automatic", randomUUID()]) {
        await expect(service.generate(album.id, key)).rejects.toMatchObject({ code: "ENRICHMENT_PAUSED" });
      }
      const usage = () => db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id));
      expect((await usage()).filter(r => r.operation === "enrich")).toHaveLength(0);
      expect(client.enrichAlbum).not.toHaveBeenCalled();
      vi.stubEnv("AI_ENRICHMENT_PAUSED", "false");
      const saved = await service.generate(album.id, "automatic");
      vi.stubEnv("AI_ENRICHMENT_PAUSED", "true");
      expect(await service.generate(album.id, randomUUID())).toEqual(saved);
      expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
      expect((await usage()).filter(r => r.operation === "enrich")).toHaveLength(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("concurrent generation, replay and repeat scans share one validated result and one charge per account", async () => {
    const { service, owner, album, client, confirm, ai } = await fixture();
    const scanId = await confirm();
    const id = album.id;
    expect(await service.read(id)).toMatchObject({ firstReleaseDate: null, insights: null });
    expect(client.enrichAlbum).not.toHaveBeenCalled();
    const key = randomUUID();
    const [one, two] = await Promise.all([service.generate(id, key), service.generate(id, randomUUID())]);
    expect(one).toEqual(two);
    expect(one).toMatchObject({ ...output.data, label: "AI interpretation", model: "test-model",
      provider: "openai", promptVersion: "enrich_v2", createdAt: expect.any(String) });
    expect(client.enrichAlbum).toHaveBeenCalledWith({
      musicbrainzReleaseGroupId: album.musicbrainzId, artist: "Example", title: "Test", firstReleaseDate: null,
    }, expect.objectContaining({ moods: expect.arrayContaining(["Dreamy"]) }));
    const [, lists] = client.enrichAlbum.mock.calls[0];
    expect(Object.keys(lists).sort()).toEqual(["characteristics", "instrumentation", "moods"]);
    expect(lists.instrumentation).toHaveLength(180);
    expect(lists.moods).toHaveLength(120);
    expect(lists.characteristics).toHaveLength(200);
    await confirm();
    await ai.remove("openai");
    expect(await service.generate(id, key)).toEqual(one);
    expect((await service.read(id))?.insights).toEqual(one);
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    const ledger = await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id));
    expect(ledger.filter((row) => row.operation === "enrich")).toMatchObject([
      { scanId, status: "succeeded", billingMode: "byok", inputTokens: 10 },
    ]);
    const other = await fixture();
    await other.confirm(id);
    expect((await other.service.read(id))?.insights).toBeNull();
    await other.service.generate(id, randomUUID());
    expect(await db.select().from(albumInsights).where(eq(albumInsights.albumId, id))).toHaveLength(2);
    const changed = { ...config, openai: { ...config.openai, model: "new-model" } };
    expect((await albumService(db, owner, changed).read(id))?.insights).toBeNull();
    await db.update(albumInsights).set({ promptVersion: "obsolete" }).where(eq(albumInsights.userId, owner.id));
    expect((await service.read(id))?.insights).toBeNull();
  });

  test("a failed v1 reservation cannot silently become a paid v2 retry", async () => {
    const { owner, service, album, client, confirm } = await fixture();
    const scanId = await confirm();
    const key = JSON.stringify([owner.id, album.id, { provider: "openai", model: "test-model", promptVersion: "enrich_v1" }]);
    const hex = createHash("sha256").update("deeg:album-insights:" + key).digest("hex");
    const requestId = [hex.slice(0, 8), hex.slice(8, 12), "8" + hex.slice(13, 16),
      "a" + hex.slice(17, 20), hex.slice(20, 32)].join("-");
    await db.insert(aiUsage).values({ requestId, scanId, userId: owner.id, operation: "enrich",
      status: "unknown", provider: "openai", model: "test-model", billingMode: "byok" });
    await expect(service.generate(album.id, "automatic")).rejects.toMatchObject({ code: "DUPLICATE_REQUEST" });
    expect(client.enrichAlbum).not.toHaveBeenCalled();
    expect((await service.generate(album.id, randomUUID())).promptVersion).toBe("enrich_v2");
  });

  test("automatic generation shares a reservation across reloads and waits for a deliberate retry", async () => {
    const { service, album, client, confirm, owner } = await fixture();
    await expect(service.generate(album.id, "automatic")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await confirm();
    client.enrichAlbum.mockRejectedValueOnce(new AIError("TIMEOUT"));
    await expect(service.generate(album.id, "automatic")).rejects.toMatchObject({ code: "TIMEOUT" });
    const reopened = albumService(db, owner, config, () => client);
    await expect(reopened.generate(album.id, "automatic")).rejects.toMatchObject({ code: "DUPLICATE_REQUEST" });
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    const saved = await reopened.generate(album.id, randomUUID());
    expect(await service.generate(album.id, "automatic")).toEqual(saved);
    expect(client.enrichAlbum).toHaveBeenCalledTimes(2);
  });

  test("unknown provider outcome preserves album, replay never dispatches, explicit retry recovers", async () => {
    const { service, owner, album, client, confirm } = await fixture();
    await confirm();
    const key = randomUUID();
    client.enrichAlbum.mockRejectedValueOnce(new AIError("TIMEOUT"));
    await expect(service.generate(album.id, key)).rejects.toMatchObject({ code: "TIMEOUT" });
    await expect(service.generate(album.id, key)).rejects.toMatchObject({ code: "DUPLICATE_REQUEST" });
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    expect(await service.read(album.id)).toMatchObject({ title: "Test", insights: null, links: album.links });
    await service.generate(album.id, randomUUID());
    expect(client.enrichAlbum).toHaveBeenCalledTimes(2);
    const rows = await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id));
    expect(rows.find((row) => row.requestId === key)?.status).toBe("unknown");
    expect(rows.every((row) => row.billingMode === "byok")).toBe(true);
  });

  for (const source of ["search", "library"] as const) {
    test(source + " insights use verified facts, share one hosted slot and never identify a cover", async () => {
      const { owner, album, client, ai } = await fixture();
      const repo = discoveryRepository(db, owner);
      if (source === "library") await repo.save(album.id, "have", album.musicbrainzId);
      else {
        const [match] = await repo.catalogue({ ids: [album.musicbrainzId] });
        await repo.recordSearch(match, randomUUID());
      }
      const limits = { ...config, hosted: { limit: 1, reserve: 5, budget: 10000 } };
      await ai.configure({ preferredProvider: "openai", billingMode: "hosted" });
      const service = albumService(db, owner, limits, () => client);
      const hosted = aiService(db, owner, limits, () => client);
      expect((await hosted.usage()).used).toBe(0);
      const generate = () => service.generate(album.id, "automatic");
      await Promise.all([generate(), generate()]);
      await generate();
      expect(client.identifyAlbum).not.toHaveBeenCalled();
      expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
      expect(client.enrichAlbum.mock.calls[0][0]).toEqual({
        musicbrainzReleaseGroupId: album.musicbrainzId, artist: album.artist,
        title: album.title, firstReleaseDate: album.firstReleaseDate,
      });
      expect((await hosted.usage()).used).toBe(1);
      expect((await repo.list("scans", { limit: 20 })).items).toHaveLength(source === "search" ? 1 : 0);
      const another = await metadataRepository(db).save({
        title: "Another", artist: "Example", firstReleaseDate: null, musicbrainzId: randomUUID(),
      }, new Date());
      await repo.save(another.id, "want", another.musicbrainzId);
      await expect(service.generate(another.id, "automatic")).rejects.toMatchObject({ code: "QUOTA" });
      expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    });
  }

  test("hosted generation uses the same scan allowance and reserves only on a cache miss", async () => {
    const { owner, album, client, confirm, ai } = await fixture();
    const scanId = await confirm();
    const limits = { ...config, hosted: { limit: 1, reserve: 5, budget: 100 } };
    await ai.configure({ preferredProvider: "openai", billingMode: "hosted" });
    const service = albumService(db, owner, limits, () => client);
    client.identifyAlbum.mockResolvedValueOnce({
      ...output, data: { coverIssue: "unrecognized", candidates: [] }, promptVersion: "identify_v2",
    });
    const hosted = aiService(db, owner, limits, () => client);
    await hosted.execute({ operation: "identify", requestId: randomUUID(), scanId,
      input: { mimeType: "image/png", bytes: new Uint8Array([1]) } });
    await service.generate(album.id, randomUUID());
    await service.generate(album.id, randomUUID());
    expect(await hosted.usage()).toMatchObject({ used: 1, limit: 1 });
    const rows = await db.select().from(aiUsage).where(eq(aiUsage.scanId, scanId));
    expect(rows.map((row) => row.operation).sort()).toEqual(["enrich", "identify"]);
    expect(rows.every((row) => row.billingMode === "hosted" && row.reservedCost === "0.000005")).toBe(true);
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
  });

  test("failed paid attempts are rate limited even when no insights were cached", async () => {
    const { service, album, client, confirm } = await fixture();
    await confirm();
    client.enrichAlbum.mockRejectedValue(new AIError("REFUSED"));
    for (let i = 0; i < 10; i++) {
      await expect(service.generate(album.id, randomUUID())).rejects.toMatchObject({ code: "REFUSED" });
    }
    await expect(service.generate(album.id, randomUUID())).rejects.toMatchObject({ code: "RATE_LIMIT" });
    expect(client.enrichAlbum).toHaveBeenCalledTimes(10);
  });

  test("v2 filters unsupported terms and resolves reviewed aliases in relevance order", async () => {
    const { service, album, client, confirm } = await fixture();
    await confirm();
    client.enrichAlbum.mockResolvedValueOnce({ ...output, data: { ...output.data,
      genres: ["unlisted imaginary genre", "shoe gaze", "shoegaze", "soul"],
      moods: ["Joy", "JOYFUL", "unlisted imaginary mood", "Dreamlike"],
      instrumentation: ["Drums", "drum kit", "Synth"], characteristics: ["Syncopation"] } });
    expect(await service.generate(album.id, "automatic")).toMatchObject({
      genres: ["shoegaze", "soul"], moods: ["Joyful", "Dreamy"], instrumentation: ["Drum kit", "Synthesizer"],
      characteristics: ["Syncopated"], promptVersion: "enrich_v2",
    });
    const [row] = await db.select().from(albumInsights).where(eq(albumInsights.albumId, album.id));
    expect(row.moods).toEqual(["Joyful", "Dreamy"]);
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
  });

  test("malformed paid enrichment is recorded once and never retried automatically", async () => {
    const { service, album, client, confirm, owner } = await fixture();
    await confirm();
    client.enrichAlbum.mockResolvedValueOnce({ ...output, data: { ...output.data,
      moods: ["Warm", "Fun", "Dreamy", "Joyful", "Tense", "Playful"] } });
    await expect(service.generate(album.id, "automatic")).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    await expect(service.generate(album.id, "automatic")).rejects.toMatchObject({ code: "DUPLICATE_REQUEST" });
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    const usage = await db.select().from(aiUsage).where(eq(aiUsage.userId, owner.id));
    expect(usage.filter(row => row.operation === "enrich")).toMatchObject([{ status: "failed", inputTokens: 10 }]);
    expect((await service.read(album.id))?.insights).toBeNull();
  });

  test("invalid content cannot populate the cache and missing keys never trigger hosted generation", async () => {
    const { service, album, client, confirm, ai } = await fixture();
    await confirm();
    client.enrichAlbum.mockResolvedValueOnce({ ...output, data: { ...output.data, summary: "" } });
    await expect(service.generate(album.id, randomUUID())).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
    await ai.remove("openai");
    await expect(service.generate(album.id, randomUUID())).rejects.toMatchObject({ code: "KEY_REQUIRED" });
    expect(client.enrichAlbum).toHaveBeenCalledTimes(1);
    expect((await service.read(album.id))?.insights).toBeNull();
  });
}
