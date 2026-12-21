import { z } from "zod";
import { provider } from "./ai-settings.ts";

export const tagFields = ["genres", "subgenres", "moods", "characteristics", "instrumentation"] as const;
export type TagField = typeof tagFields[number];
export const categoryOf = (field: TagField) => field === "subgenres" ? "genres" : field;
export const tagLimit = 5;

function sections<T extends z.ZodType>(schema: T) {
  return { genres: schema, subgenres: schema, moods: schema, characteristics: schema, instrumentation: schema };
}
const label = z.string().trim().min(1).max(80);
const tags = z.array(label).max(12);
const prose = {
  summary: z.string().trim().min(1).max(1200), context: z.string().trim().max(1200).nullable(),
};
// Legacy payloads and private historical values retain their original bounds.
export const insights = z.strictObject({ ...prose, ...sections(tags) });
export type InsightContent = z.infer<typeof insights>;
export const generatedInsights = z.strictObject({ ...prose, ...sections(z.array(label).max(tagLimit)) });

export const tagOption = z.strictObject({ id: z.uuid(), label });
export type TagOption = z.infer<typeof tagOption>;
export const selections = z.strictObject(sections(z.array(tagOption).max(tagLimit)));
export type Selections = z.infer<typeof selections>;
export const suggestions = z.strictObject({
  items: z.array(tagOption).max(20), next: z.int().positive().nullable(),
});

const ids = z.array(z.uuid().toLowerCase()).max(tagLimit)
  .refine(values => new Set(values).size === values.length);
export const replacements = z.strictObject({ ...prose, ...sections(ids) }).partial()
  .refine(value => Object.keys(value).length > 0 && !value.summary?.includes("\0") && !value.context?.includes("\0"));
export type Changes = z.infer<typeof replacements>;
export const editInput = z.union([
  z.strictObject({ revision: z.uuid(), changes: replacements }),
  z.strictObject({ revision: z.uuid(), personal: z.null() }),
]);
export type InsightEdit = z.infer<typeof editInput>;

export const interpretation = generatedInsights.extend({
  revision: z.uuid(),
  original: insights.nullable(),
  selections,
  savedTags: insights.omit({ summary: true, context: true }).optional(),
  genreSource: z.enum(["personal", "musicbrainz", "ai"]),
  aiClassification: z.strictObject({ genres: tags, subgenres: tags }).optional(),
  label: z.literal("AI interpretation"),
  provider, model: z.string().min(1).max(128), promptVersion: z.string().min(1).max(128),
  createdAt: z.iso.datetime(),
});
export type Interpretation = z.infer<typeof interpretation>;
