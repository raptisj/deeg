import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { expect, test, vi } from "vitest";
import { user } from "../../src/db/schema/auth";
import { aiService } from "../../src/server/services/ai";
import { readAIConfig } from "../../src/server/ai/config";
import { aiUsage, scans } from "../../src/db/schema/app";
import { AIError } from "../../src/server/ai/errors";
import { MetadataError } from "../../src/server/metadata/contracts";
import { metadataRepository } from "../../src/server/repositories/metadata";
import { view } from "../../src/server/repositories/scans";
import { metadataService } from "../../src/server/services/metadata";
import { scanService } from "../../src/server/services/scans";

const hint = { artist: "Example", title: "Test", confidence: "high", year: 2001 };
const image = () => ({ bytes: new Uint8Array([11, 12, 13]), mimeType: "image/jpeg" as const });
const deadline = () => Date.now() + 30000;

export function scanScenarios(db: NodePgDatabase) {
  async function setup() {
    const owner = { id: randomUUID() };
    await db.insert(user).values({ ...owner, name: "Test", email: owner.id + "@example.com" });
    const match = { artist: hint.artist, title: hint.title, musicbrainzId: randomUUID(), firstReleaseDate: "2001" };
    const execute = vi.fn().mockResolvedValue({ data: { coverIssue: null, candidates: [hint] } });
    const search = vi.fn().mockResolvedValue([match]);
    const lookup = vi.fn().mockResolvedValue(match);
    const metadata = metadataService(metadataRepository(db), { search, lookup }, 0);
    const onCompleted = vi.fn();
    const service = scanService(db, owner, { execute }, metadata, onCompleted);
    return { onCompleted, service, execute, search, lookup, match, owner, metadata };
  }

  test("scan diagnostics distinguish empty searches, cover issues and failures without private data", async () => {
    const { service, execute, search } = await setup();
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    try {
      execute.mockResolvedValueOnce({ provider: "gemini", data: { coverIssue: null, candidates: [hint] } });
      search.mockResolvedValueOnce([]);
      const key = randomUUID();
      await service.start(key, image(), deadline());
      await service.start(key, image(), deadline());
      const events = log.mock.calls.map(([line]) => JSON.parse(line));
      const common = {
        event: "scan_stage", requestId: expect.any(String), provider: "gemini",
        candidateCount: 1, outcome: "succeeded",
      };
      expect(events).toEqual([
        { ...common, stage: "recognition" },
        { ...common, stage: "musicbrainz_search", matchCount: 0 },
      ]);
      expect(events[0].requestId).toBe(events[1].requestId);

      log.mockClear();
      execute.mockResolvedValueOnce({ provider: "gemini", data: { coverIssue: "unrecognized", candidates: [] } });
      await service.start(randomUUID(), image(), deadline());
      execute.mockRejectedValueOnce(new AIError("TIMEOUT"));
      await service.start(randomUUID(), image(), deadline(), { provider: "gemini", expectedBillingMode: "hosted" });
      expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
        { ...common, stage: "recognition", candidateCount: 0, outcome: "unrecognized" },
        { ...common, stage: "recognition", candidateCount: 0, outcome: "failed", errorCode: "AI_TIMEOUT" },
      ]);
    } finally {
      log.mockRestore();
    }
  });

  test("recognition outages name the selected provider and preserve an image retry", async () => {
    const { service, execute } = await setup();
    execute.mockRejectedValueOnce(new AIError("UNAVAILABLE"));
    const { row } = await service.start(randomUUID(), image(), deadline(), {
      provider: "gemini", expectedBillingMode: "hosted",
    });
    expect(view(row)).toMatchObject({
      retry: "image",
      error: { code: "AI_UNAVAILABLE", message: "Cover recognition with Gemini is temporarily unavailable. Try again later." },
    });
  });

  test("a real BYOK reservation records identification exactly once with no enrichment", async () => {
    const { owner, metadata } = await setup();
    const identifyAlbum = vi.fn().mockResolvedValue({
      data: { coverIssue: null, candidates: [hint] }, provider: "openai", model: "fixture",
      promptVersion: "identify_v2", usage: { inputTokens: 7, outputTokens: 5 },
    });
    const enrichAlbum = vi.fn();
    const ai = aiService(db, owner, readAIConfig(process.env), () => ({
      validateCredentials: async () => true, identifyAlbum, enrichAlbum,
    }));
    await ai.save({ provider: "openai", apiKey: randomUUID() });
    await ai.configure({ preferredProvider: "openai", billingMode: "byok" });
    const service = scanService(db, owner, ai, metadata);
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline());
    expect(row.status).toBe("completed");
    await service.start(key, image(), deadline());
    const usage = await db.select().from(aiUsage).where(eq(aiUsage.scanId, row.id));
    expect(usage).toMatchObject([{ operation: "identify", status: "succeeded", billingMode: "byok", inputTokens: 7 }]);
    expect(identifyAlbum).toHaveBeenCalledTimes(1);
    expect(enrichAlbum).not.toHaveBeenCalled();
  });

  test("one-cover selection survives retries, preserves defaults and refuses a billing switch", async () => {
    const { owner, metadata } = await setup();
    const config = readAIConfig({ ...process.env, GEMINI_MODEL: "test-gemini", GEMINI_API_KEY: "test-only" });
    const identifyAlbum = vi.fn().mockRejectedValueOnce(new AIError("TIMEOUT")).mockResolvedValue({
      data: { coverIssue: null, candidates: [hint] }, provider: "gemini", model: "test-gemini", usage: {},
    });
    const ai = aiService(db, owner, config, () => ({
      validateCredentials: async () => true, identifyAlbum, enrichAlbum: vi.fn(),
    }));
    const saved = { preferredProvider: "openai", billingMode: "byok" };
    await ai.save({ provider: "openai", apiKey: randomUUID() });
    await ai.configure(saved);
    const service = scanService(db, owner, ai, metadata);
    const choice = { provider: "gemini", expectedBillingMode: "byok" } as const;
    const missing = await service.start(randomUUID(), image(), deadline(), choice);
    expect(missing.row.failure?.error.code).toBe("AI_KEY_REQUIRED");
    expect(identifyAlbum).not.toHaveBeenCalled();
    await ai.save({ provider: "gemini", apiKey: randomUUID() });
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline(), choice);
    expect(row.failure?.error.code).toBe("AI_TIMEOUT");
    await service.start(key, image(), deadline(), { ...choice, provider: "openai" });
    expect(identifyAlbum).toHaveBeenCalledTimes(1);
    const retry = await service.retry(row.id, row.revision, deadline(), image());
    expect(view(retry)).toMatchObject({ status: "completed", recognitionProvider: "gemini" });
    expect(await ai.settings()).toEqual(saved);
    const usage = await db.select().from(aiUsage).where(eq(aiUsage.scanId, row.id));
    expect(usage).toHaveLength(2);
    expect(usage.every(r => r.provider === "gemini" && r.billingMode === "byok")).toBe(true);
    await ai.configure({ ...saved, billingMode: "hosted" });
    const stale = await service.retry(missing.row.id, missing.row.revision, deadline(), image());
    expect(stale.failure?.error.code).toBe("AI_SETTINGS_CHANGED");
    expect(identifyAlbum).toHaveBeenCalledTimes(2);
  });

  test("clear recognition requires verification, persists one completed scan and supports repeat scans", async () => {
    const { service, execute, lookup, match, onCompleted } = await setup();
    const key = randomUUID();
    const attempts = await Promise.all([service.start(key, image(), deadline()), service.start(key, image(), deadline())]);
    expect(attempts[0].row.id).toBe(attempts[1].row.id);
    expect(execute).toHaveBeenCalledTimes(1);
    expect(lookup).toHaveBeenCalledWith(match.musicbrainzId);
    const completed = await service.read(attempts[0].row.id);
    expect(view(completed)).toMatchObject({ status: "completed", verified: match, candidates: [] });
    expect(onCompleted.mock.calls).toEqual([[match.musicbrainzId]]);
    const [stored] = await db.select().from(scans).where(eq(scans.id, completed.id));
    expect(stored.scannedAt).toBeInstanceOf(Date);
    expect(Object.keys(stored.candidates as object).sort()).toEqual(["hints", "matches", "revision", "selected"]);
    expect(execute.mock.calls[0][0].input.bytes.every((b: number) => b === 0)).toBe(true);
    const repeat = await service.start(randomUUID(), image(), deadline());
    expect(repeat.row.id).not.toBe(completed.id);
    expect(repeat.row.albumId).toBe(completed.albumId);
  });

  test("uncertain or conflicting suggestions require a real selection and enforce owner isolation", async () => {
    const { service, execute, match, lookup, onCompleted } = await setup();
    execute.mockResolvedValueOnce({ data: { coverIssue: null, candidates: [{ ...hint, confidence: "low" }] } });
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(row.status).toBe("needs_confirmation");
    expect(lookup).not.toHaveBeenCalled();
    const choice = { musicbrainzId: match.musicbrainzId };
    const other = (await setup()).service;
    await expect(other.read(row.id)).rejects.toMatchObject({ status: 404 });
    await expect(other.confirm(row.id, choice, deadline())).rejects.toMatchObject({ status: 404 });
    await expect(other.retry(row.id, row.revision, deadline(), image())).rejects.toMatchObject({ status: 404 });
    await expect(service.confirm(row.id, { musicbrainzId: randomUUID() }, deadline())).rejects.toMatchObject({ status: 400 });
    expect(onCompleted).not.toHaveBeenCalled();
    const confirmed = await service.confirm(row.id, choice, deadline());
    expect(confirmed.status).toBe("completed");
    expect(await service.confirm(row.id, choice, deadline())).toEqual(confirmed);
    expect(onCompleted.mock.calls).toEqual([[match.musicbrainzId]]);
    await expect(service.confirm(row.id, { musicbrainzId: randomUUID() }, deadline())).rejects.toMatchObject({ status: 409 });
    expect(lookup).toHaveBeenCalledTimes(1);
  });

  test("a non-cover cannot be confirmed even with a manual query", async () => {
    const { service, execute, match, search, lookup } = await setup();
    execute.mockResolvedValueOnce({ data: { coverIssue: "not_a_cover", candidates: [] } });
    const key = randomUUID();
    const { row } = await service.start(key, image(), deadline());
    expect(view(await service.read(row.id))).toMatchObject({ coverIssue: "not_a_cover", retry: null });
    expect((await service.start(key, image(), deadline())).row).toEqual(row);
    for (const query of [undefined, "Test"]) {
      await expect(service.confirm(row.id, { query, musicbrainzId: match.musicbrainzId }, deadline()))
        .rejects.toMatchObject({ code: "NOT_A_COVER" });
    }
    expect(search).not.toHaveBeenCalled();
    expect(lookup).not.toHaveBeenCalled();
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test.each(["unclear", "unrecognized"])("%s cover supports verified manual correction", async (coverIssue) => {
    const { service, execute, match } = await setup();
    execute.mockResolvedValueOnce({ data: { coverIssue, candidates: [] } });
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(view(row)).toMatchObject({ status: "needs_confirmation", coverIssue, candidates: [] });
    const query = "Test";
    await expect(service.confirm(row.id, { query, musicbrainzId: randomUUID() }, deadline())).rejects.toMatchObject({ status: 400 });
    const done = await service.confirm(row.id, { query, musicbrainzId: match.musicbrainzId }, deadline());
    expect(done.status).toBe("completed");
    expect(execute).toHaveBeenCalledTimes(1);
  });

  test("multiple catalog results never silently choose the first candidate", async () => {
    const { service, search, lookup, match } = await setup();
    search.mockResolvedValueOnce([match, { ...match, musicbrainzId: randomUUID() }]);
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(view(row).candidates).toHaveLength(2);
    expect(lookup).not.toHaveBeenCalled();
  });

  test("failed recognition retries only with image and replaying the revision cannot charge twice", async () => {
    const { service, execute } = await setup();
    execute.mockRejectedValueOnce(new AIError("TIMEOUT"));
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(view(row)).toMatchObject({ status: "failed", retry: "image", error: { code: "AI_TIMEOUT" } });
    await expect(service.retry(row.id, row.revision, deadline())).rejects.toMatchObject({ status: 400 });
    const retry = () => service.retry(row.id, row.revision, deadline(), image());
    await Promise.allSettled([retry(), retry()]);
    expect((await retry()).status).toBe("completed");
    expect(execute).toHaveBeenCalledTimes(2);
  });

  test("catalog search and lookup failures retry without a photo or new AI charge", async () => {
    const { service, execute, search, lookup } = await setup();
    search.mockRejectedValueOnce(new MetadataError("TIMEOUT"));
    lookup.mockRejectedValueOnce(new MetadataError("UNAVAILABLE"));
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(view(row).retry).toBe("metadata");
    const result = await service.retry(row.id, row.revision, deadline());
    expect(view(result)).toMatchObject({ retry: "metadata", error: { code: "METADATA_UNAVAILABLE" } });
    const done = await service.retry(row.id, result.revision, deadline());
    expect(done.status).toBe("completed");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(2);
  });

  test("malformed results and timeouts cannot write an album or raw failure details", async () => {
    const { service, execute, lookup } = await setup();
    execute.mockResolvedValueOnce({ data: { coverIssue: null, candidates: [{ ...hint, raw: "sensitive" }] } });
    const { row } = await service.start(randomUUID(), image(), deadline());
    expect(row.status).toBe("failed");
    expect(JSON.stringify(row)).not.toContain("sensitive");
    execute.mockImplementationOnce(() => new Promise(() => {}));
    const timed = await service.retry(row.id, row.revision, Date.now() + 50, image());
    expect(view(timed).error?.code).toBe("TIMEOUT");
    expect(lookup).not.toHaveBeenCalled();
  });
}
