import "server-only";
import { z } from "zod";
import { apiKey } from "../../lib/ai-settings";

const positive = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive());
const model = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/);
const policy = z.object({
  limit: positive,
  budget: positive,
  reserve: positive,
}).refine((p) => p.reserve <= p.budget);

export function readAIConfig(env: Record<string, string | undefined>) {
  const limits = policy.safeParse({
    limit: env.HOSTED_SCAN_LIMIT_PER_DAY,
    budget: env.HOSTED_DAILY_BUDGET_MICRO_USD,
    reserve: env.HOSTED_REQUEST_MAX_MICRO_USD,
  });
  const timeout = positive.pipe(z.number().max(2147483647)).safeParse(env.AI_REQUEST_TIMEOUT_MS).data;
  const secret = env.AI_CREDENTIALS_ENCRYPTION_KEY;
  const key = secret && /^[a-fA-F0-9]{64}$/.test(secret) ? Buffer.from(secret, "hex") : undefined;
  return {
    key, timeout,
    hosted: env.HOSTED_AI_ENABLED === "true" ? limits.data : undefined,
    openai: { model: model.safeParse(env.OPENAI_MODEL).data, key: apiKey.safeParse(env.OPENAI_API_KEY).data },
    gemini: { model: model.safeParse(env.GEMINI_MODEL).data, key: apiKey.safeParse(env.GEMINI_API_KEY).data },
  };
}

export type AIConfig = ReturnType<typeof readAIConfig>;
