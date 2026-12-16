import { z } from "zod";

export const provider = z.enum(["openai", "gemini"]);
export type Provider = z.infer<typeof provider>;
export const billing = z.enum(["byok", "hosted"]);
export const selection = z.strictObject({ preferredProvider: provider, billingMode: billing });
export const apiKey = z.string().regex(/^[\x21-\x7e]{1,2048}$/);
export const credential = z.strictObject({ provider, apiKey });
export const providerStatus = z.object({
  provider, byok: z.boolean(), hosted: z.boolean(), hasCredential: z.boolean(),
});
export const preferences = z.object({
  preferredProvider: provider.nullable(), billingMode: billing.nullable(),
});
export const allowance = z.object({
  limit: z.int().positive().nullable(), used: z.int().nonnegative(), resetAt: z.iso.datetime(),
  hostedAvailable: z.boolean(),
});
