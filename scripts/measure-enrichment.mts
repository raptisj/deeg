import { z } from "zod";
import { snapshot } from "./vocabulary.mts";
import { compactVocabulary } from "../src/server/ai/enrichment.mts";
import { createProvider, enrichmentVersion, maxTokens } from "../src/server/ai/providers.ts";
import { AIError } from "../src/server/ai/errors.ts";

// Fixed public fixture. Never read a user record, photo, credential store or database.
const album = {
  musicbrainzReleaseGroupId: "00000000-0000-4000-8000-000000000001",
  artist: "Miles Davis", title: "Kind of Blue", firstReleaseDate: "1959",
};
const args = z.union([z.tuple([]), z.tuple([z.literal("--live"), z.enum(["openai", "gemini"])])]);
const positive = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.int().positive());

async function run() {
  const [, provider] = args.parse(process.argv.slice(2));
  const data = snapshot();
  const lists = compactVocabulary(data.tags.filter(tag => tag.active));
  const reserve = positive.safeParse(process.env.HOSTED_REQUEST_MAX_MICRO_USD).data;
  const budget = positive.safeParse(process.env.HOSTED_DAILY_BUDGET_MICRO_USD).data;
  console.log({
    prompt: enrichmentVersion, vocabulary: data.version,
    descriptors: Object.values(lists).flat().length, dataBytes: Buffer.byteLength(JSON.stringify({ album, vocabulary: lists })),
    maxOutputTokens: maxTokens, reservationMicroUSD: reserve ?? null, dailyBudgetMicroUSD: budget ?? null,
  });
  if (!provider) {
    console.log("Offline preview only. No provider request or usage reservation.");
    return;
  }
  const prefix = provider.toUpperCase();
  const key = z.string().min(1).parse(process.env[prefix + "_API_KEY"]);
  const model = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/).parse(process.env[prefix + "_MODEL"]);
  const timeout = positive.pipe(z.number().max(2147483647)).parse(process.env.AI_REQUEST_TIMEOUT_MS);
  const client = createProvider(provider, model, key, timeout);
  const start = performance.now();
  try {
    const { usage } = await client.enrichAlbum(album, lists);
    console.log({ provider, model, milliseconds: Math.round(performance.now() - start), ...usage });
    if (usage.inputTokens == null || usage.outputTokens == null) throw new Error();
  } catch (error) {
    if (error instanceof AIError) console.error({ provider, code: error.code,
      milliseconds: Math.round(performance.now() - start), ...error.usage });
    throw error;
  }
}

run().catch(() => {
  console.error("Measurement incomplete. Check arguments, local provider settings and usage before retrying.");
  process.exitCode = 1;
});
