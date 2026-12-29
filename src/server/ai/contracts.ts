import { z } from "zod";
import type { Provider } from "../../lib/ai-settings";
import { coverIssue } from "../../lib/cover-issue.ts";
import type { generatedInsights } from "../../lib/insights";
import type { Vocabulary } from "./enrichment.mts";
import { date, text } from "../../lib/metadata.ts";
import type { Usage } from "./errors";

const label = z.string().min(1).max(200);
const searchTerm = label.trim().min(1).refine(term => !/\p{Cc}/u.test(term));
const searchHint = z.strictObject({ artist: searchTerm, title: searchTerm }).nullable();
const identity = z.strictObject({
  artist: label, title: label, year: z.int().min(1000).max(9999).nullable(),
  confidence: z.enum(["low", "medium", "high"]),
  searchHint,
});
function identificationSchema<T extends z.ZodType>(candidate: T) {
  return z.strictObject({
    coverIssue: coverIssue.nullable(),
    candidates: z.array(candidate).max(5),
  }).refine(({ coverIssue, candidates }) => (coverIssue === null) === (candidates.length > 0));
}
// Provider responses use required nullable fields. Older attempts have no search hint.
export const identificationResponse = identificationSchema(identity);
export const identification = identificationSchema(identity.partial({ searchHint: true }));
export const enrichmentAlbum = z.strictObject({
  musicbrainzReleaseGroupId: z.uuid().nullable(), artist: text, title: text,
  firstReleaseDate: date.nullable(),
});
// Internal boundary for a future upload processor. Never accepts a URL.
export const imageInput = z.strictObject({
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.length > 0),
});
export type ImageInput = z.infer<typeof imageInput>;
export type EnrichmentAlbum = z.infer<typeof enrichmentAlbum>;
export type Result<T> = {
  data: T; provider: Provider; model: string; promptVersion: string; usage: Usage;
};
export interface AIProvider {
  identifyAlbum(input: ImageInput, requestId?: string): Promise<Result<z.infer<typeof identification>>>;
  enrichAlbum(album: EnrichmentAlbum, vocabulary: Vocabulary): Promise<Result<z.infer<typeof generatedInsights>>>;
  validateCredentials(): Promise<boolean>;
}
export type ProviderFactory = (provider: Provider, model: string, key: string, timeout: number) => AIProvider;
