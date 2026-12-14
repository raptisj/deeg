import { z } from "zod";
import type { Provider } from "../../lib/ai-settings";
import type { Usage } from "./errors";

const label = z.string().min(1).max(200);
export const identification = z.strictObject({
  candidates: z.array(z.strictObject({
    artist: label, title: label, year: z.int().min(1000).max(9999).nullable(),
    confidence: z.enum(["low", "medium", "high"]),
  })).max(5),
});
const tags = z.array(z.string().min(1).max(80)).max(12);
export const insights = z.strictObject({
  summary: z.string().min(1).max(1200), context: z.string().max(1200).nullable(),
  genres: tags, subgenres: tags, moods: tags, instrumentation: tags, characteristics: tags,
});
export const verifiedAlbum = z.strictObject({
  musicbrainzReleaseGroupId: z.uuid(), artist: label, title: label,
  firstReleaseDate: z.string().regex(/^\d{4}(-\d{2}){0,2}$/).nullable(),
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
  enrichAlbum(album: VerifiedAlbum): Promise<Result<z.infer<typeof insights>>>;
  validateCredentials(): Promise<boolean>;
}
export type ProviderFactory = (provider: Provider, model: string, key: string, timeout: number) => AIProvider;
