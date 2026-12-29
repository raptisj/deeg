import * as analytics from "../../src/server/analytics";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { user } from "../../src/db/schema/auth";
import { aiService } from "../../src/server/services/ai";
import { readAIConfig } from "../../src/server/ai/config";
import { shopRepository } from "../../src/server/repositories/shops";
import { discoveryRepository } from "../../src/server/repositories/discovery";
import { checkProvisional } from "../../src/server/services/provisional";
import { albums, aiUsage, scans, shops } from "../../src/db/schema/app";
import { AIError } from "../../src/server/ai/errors";
import { MetadataError } from "../../src/server/metadata/contracts";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { view } from "../../src/server/repositories/scans";
import { metadataService } from "../../src/server/services/metadata";
import { scanService } from "../../src/server/services/scans";

const hint = {
  artist: "Example",
  title: "Test",
  confidence: "high",
  year: 2001,
};
const image = () => ({
  bytes: new Uint8Array([11, 12, 13]),
  mimeType: "image/jpeg" as const,
});
const deadline = () => Date.now() + 30000;

export function scanScenarios(db: NodePgDatabase) {
  async function setup(ttlMs = 0) {
    const owner = { id: randomUUID() };
    await db
      .insert(user)
      .values({ ...owner, name: "Test", email: owner.id + "@example.com" });
    const match = {
      artist: hint.artist,
      title: hint.title,
      musicbrainzId: randomUUID(),
      firstReleaseDate: "2001",
    };
    const execute = vi
      .fn()
      .mockResolvedValue({ data: { coverIssue: null, candidates: [hint] } });
    const search = vi.fn().mockResolvedValue([match]);
    const lookup = vi.fn().mockResolvedValue(match);
    const metadata = metadataService(
      metadataRepository(db),
      { search, lookup },
      ttlMs,
    );
    const onCompleted = vi.fn();
    const service = scanService(db, owner, { execute }, metadata, onCompleted);
    return {
      onCompleted,
      service,
      execute,
      search,
      lookup,
      match,
      owner,
      metadata,
    };
  }

  test.each([false, true])("private confirmations are revision bound and isolated, saved=%s", async saved => {
    const { owner, execute, metadata, search } = await setup();
    const other = await setup();
    const service = scanService(db, owner, { execute }, metadata, undefined, randomUUID(), saved);
    const captured = new Date(Date.now() - 60000);
    search.mockResolvedValue([]);
    const { row } = await service.start(randomUUID(), image(), deadline(),
      { provider: "gemini", expectedBillingMode: "hosted" }, undefined, captured);
    const details = { artist: "Andreas Polyzogopoulos " + randomUUID(), title: "Petrichor", year: 2023 };
    const input = { details, revision: row.revision };
    await expect(other.service.confirm(row.id, input, deadline())).rejects.toMatchObject({ code: "NOT_FOUND" });
    for (const invalid of [{ ...input, userId: other.owner.id }, { ...input, details: { ...details, artist: " " } },
      { ...input, details: { ...details, year: 0 } }]) {
      await expect(service.confirm(row.id, invalid, deadline())).rejects.toMatchObject({ code: "INVALID_INPUT" });
    }
    await expect(service.confirm(row.id, { ...input, revision: randomUUID() }, deadline())).rejects.toMatchObject({ code: "CONFLICT" });
    const done = await service.confirm(row.id, input, deadline());
    const id = done.albumId!;
    expect(view(done)).toMatchObject({ status: "completed", provisional: details, verified: null });
    expect(await service.confirm(row.id, input, deadline())).toEqual(done);
    await expect(service.confirm(row.id, { ...input, details: { ...details, year: null } }, deadline()))
      .rejects.toMatchObject({ code: "CONFLICT" });
    const mine = discoveryRepository(db, owner);
    const theirs = discoveryRepository(db, other.owner);
    expect((await mine.list("scans", { limit: 10 })).items).toMatchObject([{ albumId: id, title: details.title }]);
    expect(await theirs.catalogue({ q: details.artist })).toEqual([]);
    expect(await mine.catalogue({ q: details.artist })).toEqual([]);
    await expect(theirs.save(id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(checkProvisional(db, other.owner, id, { details }, metadata)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await mine.save(id, "have");
    const result = await checkProvisional(db, owner, id, {}, metadata);
    expect(result.albumId).toBe(id);
    const [privateRow] = await db.select().from(albums).where(eq(albums.id, id));
    expect(privateRow.verifyAfter!.getTime()).toBeGreaterThan(Date.now() + 6 * 86400000);
    const before = search.mock.calls.length;
    await checkProvisional(db, owner, id, {}, metadata);
    expect(search).toHaveBeenCalledTimes(before);
    const candidate = { ...details, firstReleaseDate: "2023", musicbrainzId: randomUUID() };
    const { artist, title, firstReleaseDate, musicbrainzId } = candidate;
    const target = { artist, title, firstReleaseDate, musicbrainzId };
    search.mockResolvedValue([target]);
    const lookup = vi.fn().mockResolvedValue(target);
    const found = metadataService(metadataRepository(db), { search, lookup }, 0);
    await db.update(albums).set({ verifyAfter: new Date(0) }).where(eq(albums.id, id));
    const verified = await checkProvisional(db, owner, id, {}, found);
    expect(verified.albumId).not.toBe(id);
    expect(view(await service.read(row.id)).verified).toEqual(target);
    const history = (await mine.list("scans", { limit: 10 })).items;
    expect(history).toHaveLength(1);
    expect(new Date(history[0].timestamp)).toEqual(captured);
    expect((await mine.list("library", { limit: 10 })).items).toMatchObject([{ albumId: verified.albumId, status: "have" }]);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test("deferred verification backs off on outages and refuses ambiguous or wrong-year matches", async () => {
    const { service, owner, search, metadata, match, lookup } = await setup();
    search.mockRejectedValueOnce(new MetadataError("UNAVAILABLE"));
    const { row } = await service.start(randomUUID(), image(), deadline());
    const details = { artist: hint.artist, title: hint.title, year: hint.year };
    const done = await service.confirm(row.id, { details, revision: row.revision }, deadline());
    const id = done.albumId!;
    const where = eq(albums.id, id);
    const read = async () => (await db.select().from(albums).where(where))[0];
    expect((await read()).verifyAfter!.getTime() - Date.now()).toBeLessThanOrEqual(900000);
    for (const results of [[match, { ...match, musicbrainzId: randomUUID() }], [{ ...match, firstReleaseDate: "2000" }]]) {
      search.mockResolvedValueOnce(results);
      await db.update(albums).set({ verifyAfter: new Date(0) }).where(where);
      expect(await checkProvisional(db, owner, id, {}, metadata)).toEqual({ albumId: id });
    }
    expect((await read()).verifyAfter!.getTime()).toBeGreaterThan(Date.now() + 29 * 86400000);
    expect(lookup).not.toHaveBeenCalled();
    await checkProvisional(db, owner, id, { details: { ...details, title: "Corrected" } }, metadata);
    expect((await read()).title).toBe("Corrected");
    expect(search).toHaveBeenLastCalledWith({ artist: hint.artist, title: "Corrected" }, expect.anything());
  });

  test("local checks reject stale, conflicting, ambiguous and untrusted identities without advancing external checks", async () => {
    const { owner, service, search, metadata, match } = await setup(60000);
    search.mockRejectedValueOnce(new MetadataError("TIMEOUT"));
    const { row } = await service.start(randomUUID(), image(), deadline());
    const details = { artist: hint.artist, title: randomUUID(), year: 2001 };
    const id = (await service.confirm(row.id, { details, revision: row.revision }, deadline())).albumId!;
    const after = new Date(Date.now() + 86400000);
    await db.update(albums).set({ verifyAfter: after }).where(eq(albums.id, id));
    const repo = metadataRepository(db);
    const save = (date: Date, year = "2001") => repo.save({ ...match, title: details.title,
      musicbrainzId: randomUUID(), firstReleaseDate: year }, date);
    const check = async () => {
      expect(await checkProvisional(db, owner, id, {}, metadata)).toEqual({ albumId: id });
      expect(search).toHaveBeenCalledTimes(1);
    };
    await save(new Date(), "1999");
    await check();
    const stale = await save(new Date(0));
    await check();
    await db.update(albums).set({ fetchedAt: new Date(), provenance: {} }).where(eq(albums.id, stale.id));
    await check();
    await db.update(albums).set({ provenance: stale.provenance }).where(eq(albums.id, stale.id));
    await save(new Date());
    await check();
    expect((await db.select().from(albums).where(eq(albums.id, id)))[0].verifyAfter).toEqual(after);
  });

  test("a correction supersedes a pending verification and duplicate visits share the lease", async () => {
    const { owner, service, search, metadata, match } = await setup();
    search.mockRejectedValueOnce(new MetadataError("TIMEOUT"));
    const { row } = await service.start(randomUUID(), image(), deadline());
    const details = { artist: hint.artist, title: hint.title, year: null };
    const done = await service.confirm(row.id, { details, revision: row.revision }, deadline());
    const id = done.albumId!;
    const started = Promise.withResolvers<void>();
    const finish = Promise.withResolvers<typeof match[]>();
    search.mockImplementationOnce(() => {
      started.resolve();
      return finish.promise;
    }).mockResolvedValueOnce([]);
    const waiting = checkProvisional(db, owner, id, {}, metadata);
    await started.promise;
    expect(await checkProvisional(db, owner, id, {}, metadata)).toEqual({ albumId: id });
    expect(search).toHaveBeenCalledTimes(2);
    const correction = { ...details, title: "Another title" };
    await checkProvisional(db, owner, id, { details: correction }, metadata);
    finish.resolve([match]);
    expect(await waiting).toEqual({ albumId: id });
    expect(view(await service.read(row.id)).provisional).toEqual(correction);
    const [current] = await db.select().from(albums).where(eq(albums.id, id));
    expect(current.title).toBe(correction.title);
    expect(current.verificationMisses).toBe(1);
  });

  test("a second account can scan the same album after restart without MusicBrainz or shared history", async () => {
    const first = await setup(60000);
    const original = (await first.service.start(randomUUID(), image(), deadline())).row;
    expect(original.status).toBe("completed");
    expect(first.search).toHaveBeenCalledTimes(1);
    expect(first.lookup).toHaveBeenCalledTimes(1);

    const second = await setup(60000);
    const history = discoveryRepository(db, second.owner);
    expect((await history.list("scans", { limit: 1 })).items).toEqual([]);
    const repeat = (await second.service.start(randomUUID(), image(), deadline())).row;
    expect(repeat.status).toBe("completed");
    expect(repeat.albumId).toBe(original.albumId);
    expect(repeat.id).not.toBe(original.id);
    expect(second.execute).toHaveBeenCalledTimes(1);
    expect(second.search).not.toHaveBeenCalled();
    expect(second.lookup).not.toHaveBeenCalled();
  });

  test("shop counts, Want pages and album locations follow private scans and current status", async () => {
    const { owner, service } = await setup();
    const other = (await setup()).owner;
    const directory = shopRepository(db, owner);
    const history = discoveryRepository(db, owner);
    const a = randomUUID(),
      b = randomUUID();
    await db.insert(shops).values(
      [a, b].map((id) => ({
        id,
        slug: id,
        name: id,
        neighbourhood: "Centre",
        address: id,
        city: "City",
        country: "GR",
      })),
    );
    const scan = async (id: string) =>
      (await service.start(randomUUID(), image(), deadline(), undefined, id))
        .row;
    const first = await scan(a);
    const second = await scan(a);
    const elsewhere = await scan(b);
    const albumId = first.albumId!;
    const saved = await history.save(albumId);
    const card = async () =>
      (await history.list("library", { limit: 1 })).items[0];
    expect(await card()).toMatchObject({ shop: { id: b }, otherShops: 1 });
    await db.insert(scans).values({
      userId: other.id,
      albumId,
      status: "completed",
      scannedAt: new Date(),
      idempotencyKey: randomUUID(),
    });
    const otherHistory = discoveryRepository(db, other);
    await otherHistory.save(albumId);
    expect(
      (await otherHistory.list("library", { limit: 1 })).items[0].shop,
    ).toBeUndefined();
    const find = async (id: string) =>
      (await directory.list()).find((item) => item.id === id);
    expect(await find(a)).toMatchObject({ discoveries: 2, wanted: 1 });
    expect(await find(b)).toMatchObject({ discoveries: 1, wanted: 1 });
    const groups = await directory.forAlbum(albumId);
    expect(groups).toHaveLength(2);
    expect(
      groups
        .find((group) => group.shop?.id === a)
        ?.scans.map((scan) => scan.id)
        .sort(),
    ).toEqual([first.id, second.id].sort());
    expect(await shopRepository(db, other).forAlbum(albumId)).toMatchObject([
      { shop: null },
    ]);
    expect(
      (await discoveryRepository(db, other).list("scans", { limit: 1 }, a))
        .items,
    ).toEqual([]);
    const wanted = { limit: 1, status: "want", total: "1" } as const;
    const all = await history.list("scans", { limit: 1, total: "1" }, a);
    expect(all.total).toBe(2);
    expect((await history.list("scans", wanted, a)).items[0].id).toBe(
      all.items[0].id,
    );
    const [stamp, id] = all.nextCursor!.split("~");
    expect(
      (await history.list("scans", { ...wanted, cursor: [stamp, id] }, a))
        .items,
    ).toEqual([]);
    await history.updateStatus(saved.row.id, "have");
    expect(await find(a)).toMatchObject({ wanted: 0 });
    expect((await history.list("scans", wanted, b)).items).toEqual([]);
    await history.updateStatus(saved.row.id, "want");
    await directory.edit(elsewhere.id, null);
    expect(await card()).toMatchObject({ shop: { id: a }, otherShops: 0 });
    expect(await find(b)).toMatchObject({
      lastScan: null,
      discoveries: 0,
      wanted: 0,
    });
    expect(await directory.forAlbum(albumId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ shop: expect.objectContaining({ id: a }) }),
        {
          shop: null,
          scans: [
            { id: elsewhere.id, scannedAt: expect.any(String), digScans: 1 },
          ],
        },
      ]),
    );
    expect(await shopRepository(db, other).forAlbum(albumId)).toMatchObject([
      { shop: null },
    ]);
    await history.removeScan(first.id);
    await history.removeScan(second.id);
    expect((await card()).shop).toBeUndefined();
    expect(await directory.forAlbum(albumId)).toMatchObject([
      { shop: null, scans: [{ id: elsewhere.id }] },
    ]);
    await history.removeScan(elsewhere.id);
    expect(await directory.forAlbum(albumId)).toEqual([]);
    expect((await history.list("library", { limit: 1 })).items[0].status).toBe(
      "want",
    );
  });

  test("shop attribution survives retries and closure, remains private and can be corrected", async () => {
    const { service, owner, execute } = await setup();
    const mine = shopRepository(db, owner);
    const other = shopRepository(db, (await setup()).owner);
    const [a, b] = [randomUUID(), randomUUID()];
    await db.insert(shops).values(
      [a, b].map((id) => ({
        id,
        slug: id,
        name: id,
        neighbourhood: "West",
        address: id,
        city: "City",
        country: "GR",
      })),
    );
    const key = randomUUID();
    await expect(
      service.start(key, image(), deadline(), undefined, randomUUID()),
    ).rejects.toMatchObject({ code: "INVALID_SHOP" });
    expect(execute).not.toHaveBeenCalled();
    execute.mockRejectedValueOnce(new AIError("TIMEOUT"));
    const captured = new Date(Date.now() - 86400000);
    const { row } = await service.start(
      key,
      image(),
      deadline(),
      undefined,
      a,
      captured,
    );
    await service.start(key, image(), deadline(), undefined, a, new Date());
    await expect(mine.edit(row.id, b)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    expect((await mine.list()).every((shop) => !shop.lastScan)).toBe(true);
    await service.retry(row.id, row.revision, deadline(), image());
    expect((await mine.list())[0]).toMatchObject({
      id: a,
      lastScan: expect.any(String),
    });
    expect((await other.list()).every((shop) => !shop.lastScan)).toBe(true);
    await expect(other.edit(row.id, b)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await db.update(shops).set({ active: false }).where(eq(shops.id, a));
    expect((await mine.list()).some((shop) => shop.id === a)).toBe(false);
    expect(
      (await service.start(key, image(), deadline(), undefined, a)).created,
    ).toBe(false);
    await expect(
      service.start(randomUUID(), image(), deadline(), undefined, a),
    ).rejects.toMatchObject({ code: "INVALID_SHOP" });
    expect(execute).toHaveBeenCalledTimes(2);
    const history = () =>
      discoveryRepository(db, owner).list("scans", { limit: 3 });
    const [original] = (await history()).items;
    expect(original.shop?.id).toBe(a);
    expect(Date.parse(original.timestamp)).toBe(captured.getTime());
    await mine.edit(row.id, b);
    await expect(mine.edit(row.id, a)).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    expect((await history()).items[0]).toMatchObject({
      shop: { id: b },
      timestamp: original.timestamp,
    });
    await mine.edit(row.id, null);
    expect((await history()).items[0].shop).toBeNull();
    expect((await mine.list()).every((shop) => !shop.lastScan)).toBe(true);
  });

  test("scan diagnostics distinguish empty searches, cover issues and failures without private data", async () => {
    const { service, execute, search } = await setup();
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      execute.mockResolvedValueOnce({
        provider: "gemini",
        data: { coverIssue: null, candidates: [hint] },
      });
      search.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      const key = randomUUID();
      await service.start(key, image(), deadline());
      await service.start(key, image(), deadline());
      const events = log.mock.calls.map(([line]) => JSON.parse(line));
      const common = {
        event: "scan_stage",
        requestId: expect.any(String),
        provider: "gemini",
        candidateCount: 1,
        outcome: "succeeded",
      };
      expect(events).toEqual([
        { ...common, stage: "recognition" },
        { event: "cover_search", requestId: events[0].requestId, mode: "title", matchCount: 0, alternativeCount: 0 },
        { ...common, stage: "musicbrainz_search", matchCount: 0 },
      ]);
      expect(events[0].requestId).toBe(events[2].requestId);
      expect(execute.mock.calls[0][0]).toMatchObject({ traceId: events[0].requestId });

      log.mockClear();
      execute.mockResolvedValueOnce({
        provider: "gemini",
        data: { coverIssue: "unrecognized", candidates: [] },
      });
      await service.start(randomUUID(), image(), deadline());
      execute.mockRejectedValueOnce(new AIError("TIMEOUT"));
      await service.start(randomUUID(), image(), deadline(), {
        provider: "gemini",
        expectedBillingMode: "hosted",
      });
      expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
        {
          ...common,
          stage: "recognition",
          candidateCount: 0,
          outcome: "unrecognized",
        },
        {
          ...common,
          stage: "recognition",
          candidateCount: 0,
          outcome: "failed",
          errorCode: "AI_TIMEOUT",
        },
      ]);
    } finally {
      log.mockRestore();
    }
  });

  test("recognition outages name the selected provider and preserve an image retry", async () => {
    const { service, execute } = await setup();
    execute.mockRejectedValueOnce(new AIError("UNAVAILABLE"));
    const { row } = await service.start(randomUUID(), image(), deadline(), {
      provider: "gemini",
      expectedBillingMode: "hosted",
    });
    expect(view(row)).toMatchObject({
      retry: "image",
      error: {
        code: "AI_UNAVAILABLE",
        message:
          "Cover recognition is temporarily unavailable. Try again later.",
      },
    });
  });

  test("a real BYOK reservation records identification exactly once with no enrichment", async () => {
    const { owner, metadata } = await setup();
    const identifyAlbum = vi.fn().mockResolvedValue({
      data: { coverIssue: null, candidates: [hint] },
      provider: "openai",
      model: "fixture",
      promptVersion: "identify_v2",
      usage: { inputTokens: 7, outputTokens: 5 },
    });
    const enrichAlbum = vi.fn();
    const ai = aiService(db, owner, readAIConfig(process.env), () => ({
      validateCredentials: async () => true,
      identifyAlbum,
      enrichAlbum,
    }));
    await ai.save({ provider: "openai", apiKey: randomUUID() });
    await ai.configure({ preferredProvider: "openai", billingMode: "byok" });
    const service = scanService(db, owner, ai, metadata);
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline());
    expect(row.status).toBe("completed");
    await service.start(key, image(), deadline());
    const usage = await db
      .select()
      .from(aiUsage)
      .where(eq(aiUsage.scanId, row.id));
    expect(usage).toMatchObject([
      {
        operation: "identify",
        status: "succeeded",
        billingMode: "byok",
        inputTokens: 7,
      },
    ]);
    expect(identifyAlbum).toHaveBeenCalledTimes(1);
    expect(enrichAlbum).not.toHaveBeenCalled();
  });

  test("one-cover selection survives retries, preserves defaults and refuses a billing switch", async () => {
    const { owner, metadata } = await setup();
    const config = readAIConfig({
      ...process.env,
      GEMINI_MODEL: "test-gemini",
      GEMINI_API_KEY: "test-only",
    });
    const identifyAlbum = vi
      .fn()
      .mockRejectedValueOnce(new AIError("TIMEOUT"))
      .mockResolvedValue({
        data: { coverIssue: null, candidates: [hint] },
        provider: "gemini",
        model: "test-gemini",
        usage: {},
      });
    const ai = aiService(db, owner, config, () => ({
      validateCredentials: async () => true,
      identifyAlbum,
      enrichAlbum: vi.fn(),
    }));
    const saved = { preferredProvider: "openai", billingMode: "byok" };
    await ai.save({ provider: "openai", apiKey: randomUUID() });
    await ai.configure(saved);
    const service = scanService(db, owner, ai, metadata);
    const choice = { provider: "gemini", expectedBillingMode: "byok" } as const;
    const queued = scanService(
      db,
      owner,
      ai,
      metadata,
      undefined,
      randomUUID(),
      true,
    );
    const changed = await queued.start(
      randomUUID(),
      image(),
      deadline(),
      choice,
    );
    expect(changed.row.failure?.error.code).toBe("AI_SETTINGS_CHANGED");
    const missing = await service.start(
      randomUUID(),
      image(),
      deadline(),
      choice,
    );
    expect(missing.row.failure?.error.code).toBe("AI_KEY_REQUIRED");
    expect(identifyAlbum).not.toHaveBeenCalled();
    await ai.save({ provider: "gemini", apiKey: randomUUID() });
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline(), choice);
    expect(row.failure?.error.code).toBe("AI_TIMEOUT");
    await service.start(key, image(), deadline(), {
      ...choice,
      provider: "openai",
    });
    expect(identifyAlbum).toHaveBeenCalledTimes(1);
    const retry = await service.retry(
      row.id,
      row.revision,
      deadline(),
      image(),
    );
    expect(view(retry)).toMatchObject({
      status: "completed",
      recognitionProvider: "gemini",
    });
    expect(await ai.settings()).toEqual(saved);
    const usage = await db
      .select()
      .from(aiUsage)
      .where(eq(aiUsage.scanId, row.id));
    expect(usage).toHaveLength(2);
    expect(
      usage.every((r) => r.provider === "gemini" && r.billingMode === "byok"),
    ).toBe(true);
    await ai.configure({ ...saved, billingMode: "hosted" });
    const stale = await service.retry(
      missing.row.id,
      missing.row.revision,
      deadline(),
      image(),
    );
    expect(stale.failure?.error.code).toBe("AI_SETTINGS_CHANGED");
    expect(identifyAlbum).toHaveBeenCalledTimes(2);
  });

  test("clear recognition requires verification, persists one completed scan and supports repeat scans", async () => {
    const { service, execute, lookup, match, onCompleted } = await setup();
    const key = randomUUID();
    const attempts = await Promise.all([
      service.start(key, image(), deadline()),
      service.start(key, image(), deadline()),
    ]);
    expect(attempts[0].row.id).toBe(attempts[1].row.id);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith(
      match.musicbrainzId,
      expect.objectContaining({ deadline: expect.any(Number) }),
    );
    const completed = await service.read(attempts[0].row.id);
    expect(view(completed)).toMatchObject({
      status: "completed",
      verified: match,
      candidates: [],
    });
    expect(onCompleted.mock.calls).toEqual([[match.musicbrainzId]]);
    const [stored] = await db
      .select()
      .from(scans)
      .where(eq(scans.id, completed.id));
    expect(stored.scannedAt).toBeInstanceOf(Date);
    expect(Object.keys(stored.candidates as object).sort()).toEqual([
      "hints",
      "matches",
      "revision",
      "selected",
    ]);
    expect(
      execute.mock.calls[0][0].input.bytes.every((b: number) => b === 0),
    ).toBe(true);
    const repeat = await service.start(randomUUID(), image(), deadline());
    expect(repeat.row.id).not.toBe(completed.id);
    expect(repeat.row.albumId).toBe(completed.albumId);
  });

  test("uncertain or conflicting suggestions require a real selection and enforce owner isolation", async () => {
    const { service, execute, match, lookup, onCompleted } = await setup();
    execute.mockResolvedValueOnce({
      data: { coverIssue: null, candidates: [{ ...hint, confidence: "low" }] },
    });
    const capturedAt = new Date(Date.now() - 86400000);
    const { row } = await service.start(
      randomUUID(),
      image(),
      deadline(),
      undefined,
      undefined,
      capturedAt,
    );
    expect(row.status).toBe("needs_confirmation");
    expect(lookup).not.toHaveBeenCalled();
    const choice = { musicbrainzId: match.musicbrainzId };
    const other = (await setup()).service;
    await expect(other.read(row.id)).rejects.toMatchObject({ status: 404 });
    await expect(
      other.confirm(row.id, choice, deadline()),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      other.retry(row.id, row.revision, deadline(), image()),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      service.confirm(row.id, { musicbrainzId: randomUUID() }, deadline()),
    ).rejects.toMatchObject({ status: 400 });
    expect(onCompleted).not.toHaveBeenCalled();
    const confirmed = await service.confirm(row.id, choice, deadline());
    expect(confirmed.status).toBe("completed");
    const [stored] = await db.select().from(scans).where(eq(scans.id, row.id));
    expect(stored.capturedAt).toEqual(capturedAt);
    expect(stored.scannedAt!.getTime()).toBeGreaterThan(capturedAt.getTime());
    expect(await service.confirm(row.id, choice, deadline())).toEqual(
      confirmed,
    );
    expect(onCompleted.mock.calls).toEqual([[match.musicbrainzId]]);
    await expect(
      service.confirm(row.id, { musicbrainzId: randomUUID() }, deadline()),
    ).rejects.toMatchObject({ status: 409 });
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  test.each([false, true])("saved=%s broader results require confirmation even for a single exact-looking hit", async (savedCover) => {
    const { owner, execute, metadata, search, lookup, match } = await setup();
    const scanner = scanService(db, owner, { execute }, metadata, undefined, randomUUID(), savedCover);
    search.mockResolvedValueOnce([]);
    const { row } = await scanner.start(randomUUID(), image(), deadline());
    expect(search.mock.calls.map(([input]) => input)).toEqual([
      { artist: hint.artist, title: hint.title }, { q: hint.title },
    ]);
    expect(row.status).toBe("needs_confirmation");
    expect(lookup).not.toHaveBeenCalled();
    await expect(scanner.confirm(row.id, { musicbrainzId: randomUUID() }, deadline()))
      .rejects.toMatchObject({ code: "INVALID_CHOICE" });
    const confirmed = await scanner.confirm(row.id, { musicbrainzId: match.musicbrainzId }, deadline());
    expect(confirmed.status).toBe("completed");
    expect(search).toHaveBeenCalledTimes(2);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test.each([false, true])("saved=%s search stops on a failed lead credit and retries metadata without recognition", async (savedCover) => {
    const { owner, execute, metadata, search, match } = await setup();
    const scanner = scanService(db, owner, { execute }, metadata, undefined, randomUUID(), savedCover);
    const artist = "Greg Foat and Sokratis Votskos";
    const title = "Impressions of Samos";
    execute.mockResolvedValueOnce({ data: { coverIssue: null,
      candidates: [{ ...hint, artist: artist + " with The Giorgos Pappas Trio", title }] } });
    search.mockResolvedValueOnce([]).mockRejectedValueOnce(new MetadataError("UNAVAILABLE"));
    const { row } = await scanner.start(randomUUID(), image(), deadline());
    expect(view(row, savedCover).retry).toBe("metadata");
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1][0]).toEqual({ artist, title });
    search.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...match, artist, title }]);
    const retried = await scanner.retry(row.id, row.revision, deadline());
    expect(retried.status).toBe("needs_confirmation");
    expect(search.mock.calls[4][0]).toEqual({ q: title });
    expect(retried.matches).toMatchObject([{ artist, title }]);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test.each([false, true])("saved=%s partial title matches stay separate and require explicit selection and verification", async (savedCover) => {
    const { owner, execute, metadata, search, lookup, match } = await setup();
    const scanner = scanService(db, owner, { execute }, metadata, undefined, randomUUID(), savedCover);
    const searchHint = { artist: "Example", title: "Someone I Love" };
    const full = { ...hint, title: "Someone I Love (Deluxe Edition)", searchHint };
    execute.mockResolvedValueOnce({ data: { coverIssue: null, candidates: [full] } });
    search.mockResolvedValueOnce([]).mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ ...match, title: "For Someone I Love" }]);
    const { row } = await scanner.start(randomUUID(), image(), deadline());
    expect(search.mock.calls.map(([input]) => input)).toEqual([
      { artist: hint.artist, title: full.title }, searchHint, { q: searchHint.title },
    ]);
    expect(view(row, savedCover).candidates).toEqual([]);
    expect(view(row, savedCover).suggestion).not.toHaveProperty("searchHint");
    expect(view(row, savedCover).alternatives).toEqual([{ ...match, title: "For Someone I Love" }]);
    expect(lookup).not.toHaveBeenCalled();
    await expect(scanner.confirm(row.id, { musicbrainzId: randomUUID() }, deadline()))
      .rejects.toMatchObject({ code: "INVALID_CHOICE" });
    lookup.mockResolvedValueOnce({ ...match, title: "For Someone I Love" });
    const done = await scanner.confirm(row.id, { musicbrainzId: match.musicbrainzId }, deadline());
    expect(done.status).toBe("completed");
    expect(lookup).toHaveBeenCalledTimes(1);
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test("initial saved outcomes count an unidentified cover once across replay and retry", async () => {
    const { owner, execute, metadata, search } = await setup();
    const saved = scanService(db, owner, { execute }, metadata, undefined, randomUUID(), true);
    const key = randomUUID();
    const choice = { provider: "gemini", expectedBillingMode: "hosted" } as const;
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      search.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
      const { row } = await saved.start(key, image(), deadline(), choice);
      await saved.start(key, image(), deadline(), choice);
      const done = await saved.retry(row.id, row.revision, deadline(), image());
      expect(done.status).toBe("completed");
      expect(done.id).toBe(row.id);
      const events = log.mock.calls.map(([line]) => JSON.parse(line))
        .filter(event => event.event === "saved_cover_result");
      expect(events).toEqual([{ event: "saved_cover_result", outcome: "unidentified" }]);
    } finally {
      log.mockRestore();
    }
  });

  test("saved no-match results retain an unverified suggestion and retry the same revision once", async () => {
    const { owner, execute, metadata, search } = await setup();
    const saved = scanService(db, owner, { execute }, metadata, undefined, randomUUID(), true);
    search.mockResolvedValueOnce([]).mockResolvedValueOnce([]);
    const { row } = await saved.start(randomUUID(), image(), deadline(), {
      provider: "gemini", expectedBillingMode: "hosted",
    });
    expect(view(await saved.read(row.id), true)).toMatchObject({
      suggestion: { artist: hint.artist, title: hint.title },
      verified: null, candidates: [], retry: "image",
    });
    expect(view(row).retry).toBeNull();
    await expect(saved.retry(row.id, row.revision, deadline())).rejects.toMatchObject({ code: "INVALID_IMAGE" });
    const done = await saved.retry(row.id, row.revision, deadline(), image());
    expect(done.status).toBe("completed");
    expect(await saved.retry(row.id, row.revision, deadline(), image())).toEqual(done);
    expect(execute).toHaveBeenCalledTimes(2);
  });

  test("a non-cover cannot be confirmed even with a manual query", async () => {
    const { service, execute, match, search, lookup } = await setup();
    execute.mockResolvedValueOnce({
      data: { coverIssue: "not_a_cover", candidates: [] },
    });
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline());
    expect(view(await service.read(row.id))).toMatchObject({
      coverIssue: "not_a_cover",
      retry: null,
    });
    expect((await service.start(key, image(), deadline())).row).toEqual(row);
    await expect(service.confirm(row.id, { revision: row.revision, details: {
      artist: "Example", title: "Test", year: null,
    } }, deadline())).rejects.toMatchObject({ code: "NOT_A_COVER" });
    for (const query of [undefined, "Test"]) {
      await expect(
        service.confirm(
          row.id,
          { query, musicbrainzId: match.musicbrainzId },
          deadline(),
        ),
      ).rejects.toMatchObject({ code: "NOT_A_COVER" });
    }
    expect(search).not.toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test.each(["unclear", "unrecognized"])(
    "%s cover supports verified manual correction",
    async (coverIssue) => {
      const { service, execute, match } = await setup();
      execute.mockResolvedValueOnce({ data: { coverIssue, candidates: [] } });
      const { row } = await service.start(randomUUID(), image(), deadline());
      expect(view(row)).toMatchObject({
        status: "needs_confirmation",
        coverIssue,
        candidates: [],
      });
      const query = "Test";
      await expect(
        service.confirm(
          row.id,
          { query, musicbrainzId: randomUUID() },
          deadline(),
        ),
      ).rejects.toMatchObject({ status: 400 });
      const done = await service.confirm(
        row.id,
        { query, musicbrainzId: match.musicbrainzId },
        deadline(),
      );
      expect(done.status).toBe("completed");
      expect(execute).toHaveBeenCalledTimes(1);
    },
  );

  test("multiple catalog results never silently choose the first candidate", async () => {
    const { service, search, lookup, match } = await setup();
    search.mockResolvedValueOnce([
      match,
      { ...match, musicbrainzId: randomUUID() },
    ]);
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(view(row).candidates).toHaveLength(2);
    expect(lookup).not.toHaveBeenCalled();
  });

  test("failed recognition retries only with image and replaying the revision cannot charge twice", async () => {
    const { service, execute } = await setup();
    execute.mockRejectedValueOnce(new AIError("TIMEOUT"));
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(view(row)).toMatchObject({
      status: "failed",
      retry: "image",
      error: { code: "AI_TIMEOUT" },
    });
    await expect(
      service.retry(row.id, row.revision, deadline()),
    ).rejects.toMatchObject({ status: 400 });
    const retry = () =>
      service.retry(row.id, row.revision, deadline(), image());
    await Promise.allSettled([retry(), retry()]);
    expect((await retry()).status).toBe("completed");
    expect(execute).toHaveBeenCalledTimes(2);
  });

  test("catalog search and lookup failures retry without a photo or new AI charge", async ({
    onTestFinished,
  }) => {
    const events = vi.spyOn(analytics, "track");
    onTestFinished(() => {
      events.mockRestore();
    });
    const { service, execute, search, lookup } = await setup();
    search.mockRejectedValueOnce(new MetadataError("TIMEOUT"));
    lookup.mockRejectedValueOnce(new MetadataError("UNAVAILABLE"));
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline());
    const other = await setup();
    await expect(other.service.readByKey(key)).rejects.toMatchObject({
      status: 404,
    });
    expect(view(await service.readByKey(key))).toMatchObject({
      id: row.id,
      retry: "metadata",
      error: { code: "METADATA_TIMEOUT" },
    });
    expect((await service.start(key, image(), deadline())).created).toBe(false);
    const result = await service.retry(row.id, row.revision, deadline());
    expect(view(result)).toMatchObject({
      retry: "metadata",
      retryCandidateId: result.matches[0].musicbrainzId,
      error: { code: "METADATA_UNAVAILABLE" },
    });
    const done = await service.retry(row.id, result.revision, deadline());
    expect(done.status).toBe("completed");
    expect(events.mock.calls.map(([, event, tags]) => [event, tags])).toEqual([
      [
        "Scan started",
        { provider: "unknown", billing: "unknown", shop: false },
      ],
      [
        "Scan failed",
        {
          provider: "unknown",
          stage: "musicbrainz_search",
          error: "METADATA_TIMEOUT",
        },
      ],
      ["Scan retried", { type: "metadata" }],
      [
        "Scan failed",
        {
          provider: "unknown",
          stage: "verification",
          error: "METADATA_UNAVAILABLE",
        },
      ],
      ["Scan retried", { type: "metadata" }],
      [
        "Scan completed",
        { provider: "unknown", method: "automatic", shop: false },
      ],
    ]);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(2);
  });

  test("malformed results and timeouts cannot write an album or raw failure details", async () => {
    const { service, execute, lookup } = await setup();
    execute.mockResolvedValueOnce({
      data: { coverIssue: null, candidates: [{ ...hint, raw: "sensitive" }] },
    });
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(row.status).toBe("failed");
    expect(JSON.stringify(row)).not.toContain("sensitive");
    execute.mockImplementationOnce(() => new Promise(() => {}));
    const timed = await service.retry(
      row.id,
      row.revision,
      Date.now() + 50,
      image(),
    );
    expect(view(timed).error?.code).toBe("TIMEOUT");
    expect(lookup).not.toHaveBeenCalled();
  });
}
