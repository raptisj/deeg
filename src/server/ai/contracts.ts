import { z } from "zod";
import type { Provider } from "../../lib/ai-settings";
import { coverIssue } from "../../lib/cover-issue.ts";
import type { generatedInsights } from "../../lib/insights";
import type { Vocabulary } from "./enrichment.mts";
import { date, text } from "../../lib/metadata.ts";
import type { Usage } from "./errors";

const label = z.string().min(1).max(200);
export const identification = z.strictObject({
  coverIssue: coverIssue.nullable(),
  candidates: z.array(z.strictObject({
    artist: label, title: label, year: z.int().min(1000).max(9999).nullable(),
    confidence: z.enum(["low", "medium", "high"]),
  })).max(5),
}).refine(({ coverIssue, candidates }) => (coverIssue === null) === (candidates.length > 0));
export const verifiedAlbum = z.strictObject({
  musicbrainzReleaseGroupId: z.uuid(), artist: text, title: text,
  firstReleaseDate: date.nullable(),
});
// Internal boundary for a future upload processor. Never accepts a URL.
export const imageInput = z.strictObject({
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  bytes: z.instanceof(Uint8Array).refine((bytes) => bytes.length > 0),
});
export type ImageInput = z.infer<typeof imageInput>;
export type VerifiedAlbum = z.infer<typeof verifiedAlbum>;
export type Result<T> = {
  data: T; provider: Provider; model: string; promptVersion: string; usage: Usage;
};
export interface AIProvider {
  identifyAlbum(input: ImageInput): Promise<Result<z.infer<typeof identification>>>;
  enrichAlbum(album: VerifiedAlbum, vocabulary: Vocabulary): Promise<Result<z.infer<typeof generatedInsights>>>;
  validateCredentials(): Promise<boolean>;
}
export type ProviderFactory = (provider: Provider, model: string, key: string, timeout: number) => AIProvider;
