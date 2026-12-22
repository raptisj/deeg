import * as analytics from "../../src/server/analytics";
import { randomUUID } from "node:crypto";
import { describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { aiUsage, aiCredentials, scans } from "../../src/db/schema/app";
import { readAIConfig } from "../../src/server/ai/config";
import { AIError } from "../../src/server/ai/errors";
import type { AIProvider } from "../../src/server/ai/contracts";
import { aiService } from "../../src/server/services/ai";

export function aiScenarios(
  db: NodePgDatabase,
  identity: () => Promise<{ id: string }>,
) {
  const config = readAIConfig(process.env);
  const own = { preferredProvider: "openai", billingMode: "byok" };
  const hosted = { ...own, billingMode: "hosted" };
  const credential = { provider: "openai", apiKey: randomUUID() };
  const success = {
    provider: "openai",
    model: "test-model",
    promptVersion: "identify_v2",
    data: { coverIssue: "unrecognized", candidates: [] },
    usage: { inputTokens: 7, outputTokens: 3 },
  } as const;
  const mock = () => ({
    validateCredentials: vi
      .fn<AIProvider["validateCredentials"]>()
      .mockResolvedValue(true),
    identifyAlbum: vi
      .fn<AIProvider["identifyAlbum"]>()
      .mockResolvedValue({
        ...success,
        data: { coverIssue: "unrecognized", candidates: [] },
      }),
    enrichAlbum: vi.fn<AIProvider["enrichAlbum"]>(),
  });
  async function task(owner: { id: string }) {
    const [row] = await db
      .insert(scans)
      .values({
        userId: owner.id,
        status: "pending",
        idempotencyKey: randomUUID(),
      })
      .returning();
    return {
      requestId: randomUUID(),
      scanId: row.id,
      operation: "identify" as const,
      input: { mimeType: "image/png" as const, bytes: new Uint8Array([1]) },
    };
  }
  describe("AI infrastructure", () => {
    test("BYOK validates before saving, scopes key changes and never charges hosted on failure", async ({
      onTestFinished,
    }) => {
      const events = vi.spyOn(analytics, "track");
      onTestFinished(() => {
        events.mockRestore();
      });
      const a = await identity();
      const b = await identity();
      const client = mock();
      const keys: boolean[] = [];
      const service = aiService(db, a, config, (_, __, key) => {
        keys.push(key === credential.apiKey);
        return client;
      });
      const second = aiService(db, b, config, () => client);
      await expect(
        service.save({ ...credential, userId: b.id }),
      ).rejects.toMatchObject({ code: "INVALID_INPUT" });
      expect(await service.save(credential)).toEqual({
        provider: "openai",
        hasCredential: true,
      });
      const [row] = await db
        .select()
        .from(aiCredentials)
        .where(eq(aiCredentials.userId, a.id));
      expect(JSON.stringify(row).includes(credential.apiKey)).toBe(false);
      expect((await second.providers())[0].hasCredential).toBe(false);
      await second.remove("openai");
      await expect(second.configure(own)).rejects.toMatchObject({
        code: "KEY_REQUIRED",
      });
      await service.configure(own);
      await service.configure(own);
      expect((await second.settings()).preferredProvider).toBeNull();
      client.validateCredentials.mockResolvedValueOnce(false);
      await expect(
        service.save({ ...credential, apiKey: "bad" }),
      ).rejects.toMatchObject({ code: "INVALID_KEY" });
      await expect(service.execute(await task(b))).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      const call = await task(a);
      client.identifyAlbum.mockRejectedValueOnce(
        new AIError("INVALID_RESPONSE", { inputTokens: 7 }),
      );
      await expect(service.execute(call)).rejects.toMatchObject({
        code: "INVALID_RESPONSE",
      });
      await expect(service.execute(call)).rejects.toMatchObject({
        code: "DUPLICATE_REQUEST",
      });
      expect(keys.at(-1)).toBe(true);
      expect(client.identifyAlbum).toHaveBeenCalledTimes(1);
      const rows = await db
        .select()
        .from(aiUsage)
        .where(eq(aiUsage.userId, a.id));
      expect(rows.every((r) => r.billingMode === "byok")).toBe(true);
      expect(rows.find((r) => r.requestId === call.requestId)).toMatchObject({
        status: "failed",
        inputTokens: 7,
        estimatedCost: null,
      });
      await service.save(credential);
      await service.remove("openai");
      expect(events.mock.calls).toEqual([
        [
          a.id,
          "Personal API key updated",
          { provider: "openai", action: "added" },
        ],
        [a.id, "AI provider changed", { provider: "openai" }],
        [
          a.id,
          "Personal API key updated",
          { provider: "openai", action: "replaced" },
        ],
        [
          a.id,
          "Personal API key updated",
          { provider: "openai", action: "removed" },
        ],
      ]);
      expect((await service.providers())[0].hasCredential).toBe(false);
      await expect(service.execute(await task(a))).rejects.toMatchObject({
        code: "KEY_REQUIRED",
      });
      expect(client.identifyAlbum).toHaveBeenCalledTimes(1);
    });

    test("parallel key validation is throttled per owner", async () => {
      const client = mock();
      const service = aiService(db, await identity(), config, () => client);
      const results = await Promise.allSettled(
        Array.from({ length: 6 }, () => service.save(credential)),
      );
      expect(results.filter((r) => r.status === "rejected")).toMatchObject([
        { reason: { code: "RATE_LIMIT" } },
      ]);
      expect(client.validateCredentials).toHaveBeenCalledTimes(5);
    });

    test("concurrent hosted requests enforce user and global caps, retaining unknown charges", async () => {
      const a = await identity();
      const b = await identity();
      const c = await identity();
      const client = mock();
      client.identifyAlbum.mockResolvedValueOnce({
        ...success,
        data: { coverIssue: "unrecognized", candidates: [] },
        usage: { ...success.usage, estimatedCost: "0.000002" },
      });
      const both = {
        ...config,
        gemini: { model: "test-gemini", key: "test-only" },
      };
      const services = [a, b, c].map((owner) =>
        aiService(db, owner, both, () => client),
      );
      await Promise.all(services.map((service) => service.configure(hosted)));
      const calls = await Promise.all([task(a), task(a)]);
      // Yesterday's photos still compete for today's single hosted slot.
      const yesterday = new Date(Date.now() - 86400000);
      for (const call of calls) {
        await db
          .update(scans)
          .set({ capturedAt: yesterday })
          .where(eq(scans.id, call.scanId));
      }
      const choice = {
        provider: "gemini",
        expectedBillingMode: "hosted",
      } as const;
      const results = await Promise.allSettled(
        calls.map((call) => services[0].execute({ ...call, choice })),
      );
      expect(await services[0].settings()).toEqual(hosted);
      expect(results.filter((r) => r.status === "rejected")).toMatchObject([
        { reason: { code: "QUOTA" } },
      ]);
      expect(await services[0].usage()).toMatchObject({ used: 1, limit: 1 });
      expect(await services[1].usage()).toEqual({
        used: 0,
        limit: 1,
        hostedAvailable: true,
        resetAt: expect.any(String),
      });
      client.identifyAlbum.mockRejectedValueOnce(new AIError("TIMEOUT"));
      const other = await Promise.all([task(b), task(c)]);
      const last = await Promise.allSettled(
        other.map((call, i) => services[i + 1].execute(call)),
      );
      expect(
        last.map((r) => r.status === "rejected" && r.reason.code).sort(),
      ).toEqual(["HOSTED_UNAVAILABLE", "TIMEOUT"]);
      expect(client.identifyAlbum).toHaveBeenCalledTimes(2);
      const rows = await db
        .select()
        .from(aiUsage)
        .where(eq(aiUsage.billingMode, "hosted"));
      expect(
        rows.every(
          (r) =>
            r.createdAt.toISOString().slice(0, 10) !==
            yesterday.toISOString().slice(0, 10),
        ),
      ).toBe(true);
      expect(rows.map((r) => r.status).sort()).toEqual([
        "succeeded",
        "unknown",
      ]);
      expect(rows.every((r) => r.reservedCost === "0.000005")).toBe(true);
      expect(rows.find((r) => r.status === "succeeded")).toMatchObject({
        provider: "gemini",
        estimatedCost: "0.000002",
        inputTokens: 7,
        outputTokens: 3,
        currency: "USD",
      });
      expect(
        rows.find((r) => r.status === "unknown")?.estimatedCost,
      ).toBeNull();
      const blocked = last.findIndex(
        (r) =>
          r.status === "rejected" && r.reason.code === "HOSTED_UNAVAILABLE",
      );
      expect(await services[blocked + 1].usage()).toEqual({
        used: 0,
        limit: 1,
        hostedAvailable: false,
        resetAt: expect.any(String),
      });
      await expect(
        services[blocked + 1].execute(other[blocked]),
      ).rejects.toMatchObject({
        code: "HOSTED_UNAVAILABLE",
        status: 429,
      });
      // Personal exhaustion takes precedence for a new scan when both limits apply.
      await expect(services[0].execute(await task(a))).rejects.toMatchObject({
        code: "QUOTA",
        status: 429,
      });
    });
  });
}
