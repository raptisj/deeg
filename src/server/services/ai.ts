import "server-only";
import { track, type AnalyticsOwner } from "../analytics";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { credential, provider, selection, type Provider } from "../../lib/ai-settings";
import { scanChoice } from "../../lib/scans";
import { seal, unseal } from "../../lib/encryption";
import { aiRepository } from "../repositories/ai";
import { type AIConfig } from "../ai/config";
import { imageInput, enrichmentAlbum, type ProviderFactory } from "../ai/contracts";
import { eq, and, ne } from "drizzle-orm";
import { dictionary } from "../../db/schema/app";
import { generatedInsights } from "../../lib/insights";
import { compactVocabulary } from "../ai/enrichment.mts";
import { labelsFor, scoringProfiles } from "../repositories/insight-scoring";
import { createProvider, enrichmentVersion } from "../ai/providers";
import { AIError, safeError, type Usage } from "../ai/errors";

const ids = { requestId: z.uuid(), scanId: z.uuid() };
const operation = z.discriminatedUnion("operation", [
  z.strictObject({ ...ids, operation: z.literal("identify"), traceId: z.uuid().optional(), input: imageInput, choice: scanChoice.optional() }),
  z.strictObject({
    operation: z.literal("enrich"), input: enrichmentAlbum, requestId: z.uuid(),
    scanId: z.uuid().nullable(), libraryItemId: z.uuid().nullable(),
  }).refine(task => !!task.scanId !== !!task.libraryItemId),
]);

function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AIError("INVALID_INPUT");
  return result.data;
}

// Construct only after resolving a verified server session. No caller-supplied owner or billing override.
export function aiService(db: NodePgDatabase, owner: AnalyticsOwner, config: AIConfig,
  factory: ProviderFactory = createProvider) {
  const repo = aiRepository(db, owner);
  function capabilities(name: Provider) {
    const ready = !!config[name].model && !!config.timeout;
    return {
      provider: name, byok: ready && !!config.key,
      hosted: ready && !!config.hosted && !!config[name].key,
    };
  }
  async function resolve(name: Provider, mode: "byok" | "hosted") {
    if (!capabilities(name)[mode]) throw new AIError("NOT_CONFIGURED");
    if (mode === "hosted") return config[name].key!;
    return unseal(config.key!, owner.id, name, await repo.read(name));
  }

  async function tracked<T extends { usage: Usage }>(
    entry: Parameters<typeof repo.reserve>[0], run: () => Promise<T>,
  ) {
    await repo.reserve(entry, config.hosted);
    let result: T;
    try {
      result = await run();
    } catch (error) {
      const failure = safeError(error);
      const uncertain = failure.code === "TIMEOUT" || failure.code === "UNAVAILABLE";
      await repo.finish(entry.requestId, uncertain ? "unknown" : "failed", failure.usage);
      throw failure;
    }
    await repo.finish(entry.requestId, "succeeded", result.usage);
    return result;
  }

  return {
    settings: repo.settings,
    async providers() {
      const rows = await repo.present();
      return provider.options.map((name) => ({
        ...capabilities(name), hasCredential: rows.some((row) => row.provider === name),
      }));
    },
    usage() {
      const enabled = provider.options.some((name) => capabilities(name).hosted);
      return repo.allowance(enabled ? config.hosted : undefined);
    },
    async configure(input: unknown) {
      const settings = validate(selection, input);
      await resolve(settings.preferredProvider, settings.billingMode);
      if (await repo.configure(settings.preferredProvider, settings.billingMode)) {
        track(owner, "AI provider changed", { provider: settings.preferredProvider });
      }
      return settings;
    },
    async save(input: unknown) {
      const { provider: name, apiKey } = validate(credential, input);
      if (!capabilities(name).byok) throw new AIError("NOT_CONFIGURED");
      const model = config[name].model!;
      await tracked({ requestId: randomUUID(), provider: name, model, operation: "validate", billingMode: "byok" }, async () => {
        if (!await factory(name, model, apiKey, config.timeout!).validateCredentials()) throw new AIError("INVALID_KEY");
        return { usage: {} };
      });
      const added = await repo.save(name, seal(config.key!, owner.id, name, apiKey));
      track(owner, "Personal API key updated", { provider: name, action: added ? "added" : "replaced" });
      return { provider: name, hasCredential: true };
    },
    async remove(name: unknown) {
      const selected = validate(provider, name);
      if (await repo.remove(selected)) {
        track(owner, "Personal API key updated", { provider: selected, action: "removed" });
      }
    },
    async execute(input: z.infer<typeof operation>, deadline?: number, expected?: z.infer<typeof selection>) {
      const task = validate(operation, input);
      if (task.operation === "enrich" && process.env.AI_ENRICHMENT_PAUSED === "true") {
        throw new AIError("ENRICHMENT_PAUSED");
      }
      const { preferredProvider, billingMode } = await repo.settings();
      const choice = task.operation === "identify" ? task.choice : undefined;
      const name = choice?.provider ?? preferredProvider;
      if (!preferredProvider || !name || !billingMode) throw new AIError("NOT_CONFIGURED");
      if (choice && choice.expectedBillingMode !== billingMode) throw new AIError("SETTINGS_CHANGED");
      if (expected && (expected.preferredProvider !== preferredProvider || expected.preferredProvider !== name || expected.billingMode !== billingMode)) {
        throw new AIError("SETTINGS_CHANGED");
      }
      const key = await resolve(name, billingMode);
      const model = config[name].model!;
      // Load only public, active descriptors before reserving any provider spend.
      const lists = task.operation === "enrich" ? compactVocabulary(await db.select({
        category: dictionary.category, label: dictionary.vocabularyLabel,
      }).from(dictionary).where(and(eq(dictionary.active, true), ne(dictionary.category, "genres")))) : null;
      return tracked({
        requestId: task.requestId, scanId: task.scanId, operation: task.operation,
        libraryItemId: task.operation === "enrich" ? task.libraryItemId : null,
        billingMode, provider: name, model,
      }, async () => {
        // A slow reservation must not dispatch a new paid request after the scan expires.
        const remaining = deadline === undefined ? config.timeout! : Math.min(config.timeout!, deadline - Date.now());
        if (remaining <= 0) throw new AIError("TIMEOUT");
        const client = factory(name, model, key, remaining);
        if (task.operation === "identify") return client.identifyAlbum(task.input, task.traceId ?? task.requestId);
        if (!lists) throw new AIError("UNAVAILABLE");
        const result = await client.enrichAlbum(task.input, lists);
        const raw = generatedInsights.safeParse(result.data).data;
        if (!raw || result.promptVersion !== enrichmentVersion || result.provider !== name || result.model !== model ||
            raw.summary.includes("\0") || raw.context?.includes("\0") ||
            Object.values(raw).some(group => Array.isArray(group) && group.some(tag => /\p{Cc}/u.test(tag)))) {
          throw new AIError("INVALID_RESPONSE", result.usage);
        }
        // Unsupported terms do not enter the legacy tag trigger. Keep the
        // strongest distinct matches in provider order, including fallback genres.
        const [canonical] = await scoringProfiles(db, [{ raw }]);
        return { ...result, data: { ...raw, ...labelsFor(canonical) } };
      });
    },
  };
}
