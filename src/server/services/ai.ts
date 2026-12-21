import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { credential, provider, selection, type Provider } from "../../lib/ai-settings";
import { scanChoice } from "../../lib/scans";
import { seal, unseal } from "../../lib/encryption";
import { aiRepository } from "../repositories/ai";
import { type AIConfig } from "../ai/config";
import { imageInput, verifiedAlbum, type ProviderFactory } from "../ai/contracts";
import { createProvider } from "../ai/providers";
import { AIError, safeError, type Usage } from "../ai/errors";

const ids = { requestId: z.uuid(), scanId: z.uuid() };
const operation = z.discriminatedUnion("operation", [
  z.strictObject({ ...ids, operation: z.literal("identify"), input: imageInput, choice: scanChoice.optional() }),
  z.strictObject({ ...ids, operation: z.literal("enrich"), input: verifiedAlbum }),
]);

function validate<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) throw new AIError("INVALID_INPUT");
  return result.data;
}

// Construct only after resolving a verified server session. No caller-supplied owner or billing override.
export function aiService(db: NodePgDatabase, owner: { id: string }, config: AIConfig,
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
      await repo.configure(settings.preferredProvider, settings.billingMode);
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
      await repo.save(name, seal(config.key!, owner.id, name, apiKey));
      return { provider: name, hasCredential: true };
    },
    async remove(name: unknown) {
      await repo.remove(validate(provider, name));
    },
    async execute(input: z.infer<typeof operation>, deadline?: number, expected?: z.infer<typeof selection>) {
      const task = validate(operation, input);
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
      return tracked({
        requestId: task.requestId, scanId: task.scanId, operation: task.operation,
        billingMode, provider: name, model,
      }, async () => {
        // A slow reservation must not dispatch a new paid request after the scan expires.
        const remaining = deadline === undefined ? config.timeout! : Math.min(config.timeout!, deadline - Date.now());
        if (remaining <= 0) throw new AIError("TIMEOUT");
        const client = factory(name, model, key, remaining);
        return task.operation === "identify" ? client.identifyAlbum(task.input) : client.enrichAlbum(task.input);
      });
    },
  };
}
