import { z } from "zod";
import { provider } from "./ai-settings";

const tags = z.array(z.string().trim().min(1).max(80)).max(12);
export const insights = z.strictObject({
  summary: z.string().trim().min(1).max(1200), context: z.string().trim().max(1200).nullable(),
  genres: tags, subgenres: tags, moods: tags, instrumentation: tags, characteristics: tags,
});

export type InsightContent = z.infer<typeof insights>;
export const editInput = z.strictObject({
  revision: z.uuid(),
  personal: insights.nullable(),
}).refine(({ personal }) => !personal || Object.values(personal).every(value =>
  Array.isArray(value) ? value.every(tag => !/\p{Cc}/u.test(tag)) : !value?.includes("\0")));

export const suggestions = z.array(z.object({
  category: z.enum(["genres", "moods", "characteristics", "instrumentation"]),
  name: z.string().min(1).max(80),
}));

export const interpretation = insights.extend({
  revision: z.uuid(),
  original: insights.nullable(),
  label: z.literal("AI interpretation"),
  provider, model: z.string().min(1).max(128), promptVersion: z.string().min(1).max(128),
  createdAt: z.iso.datetime(),
});
export type Interpretation = z.infer<typeof interpretation>;
