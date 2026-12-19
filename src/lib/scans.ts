import { z } from "zod";
import { billing, provider } from "./ai-settings";
import { candidate, mbid } from "./metadata";
import { candidateArtworkMap } from "./discovery";

export const scanChoice = z.strictObject({ provider, expectedBillingMode: billing });
export type ScanChoice = z.infer<typeof scanChoice>;

export const coverIssue = z.enum(["not_a_cover", "unclear", "unrecognized"]);
export const scanId = z.uuid();
export const confirmInput = z.strictObject({
  musicbrainzId: mbid,
  query: z.string().trim().min(1).max(200).regex(/^[^\p{Cc}]+$/u).optional(),
});
export const problem = z.object({
  code: z.string(), message: z.string(), retryable: z.boolean(),
});
export const scanView = z.object({
  id: scanId,
  coverIssue: coverIssue.optional(),
  recognitionProvider: provider.optional(),
  revision: z.uuid(),
  status: z.enum(["identifying", "verifying", "needs_confirmation", "failed", "completed"]),
  candidates: z.array(candidate),
  candidateArtwork: candidateArtworkMap.optional(),
  albumId: z.uuid().nullable(),
  verified: candidate.nullable(),
  retry: z.enum(["image", "metadata"]).nullable(),
  error: problem.nullable(),
});
export type ScanView = z.infer<typeof scanView>;
export const choices = z.object({
  candidates: z.array(candidate),
  candidateArtwork: candidateArtworkMap.optional(),
});
