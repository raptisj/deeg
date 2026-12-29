import { coverIssue } from "./cover-issue";
import { z } from "zod";
import { billing, provider } from "./ai-settings";
import { candidate, mbid, text } from "./metadata";
import { candidateArtworkMap, libraryStatus } from "./discovery";

export const scanChoice = z.strictObject({ provider, expectedBillingMode: billing });
export type ScanChoice = z.infer<typeof scanChoice>;

export { coverIssue };
export const scanId = z.uuid();
export const albumDetails = z.strictObject({
  artist: text.max(200), title: text.max(200),
  year: z.int().min(1000).max(9999).nullable(),
});
export type AlbumDetails = z.infer<typeof albumDetails>;
export const provisionalInput = z.strictObject({ details: albumDetails, revision: z.uuid() });
export const confirmInput = z.strictObject({
  musicbrainzId: mbid,
  query: z.string().trim().min(1).max(200).regex(/^[^\p{Cc}]+$/u).optional(),
});
export const problem = z.object({
  code: z.string(), message: z.string(), retryable: z.boolean(),
});
// Older server records and local drafts can contain provider names in their messages.
export function scanMessage(code: string, fallback: string) {
  switch (code) {
    case "AI_UNAVAILABLE": return "Cover recognition is temporarily unavailable. Try again later.";
    case "AI_TIMEOUT": return "Cover recognition timed out. Try again.";
    case "AI_INVALID_RESPONSE": return "We couldn’t read the recognition result. Try again.";
    default: return fallback;
  }
}
export const scanProblem = problem.transform(error => ({
  ...error, message: scanMessage(error.code, error.message),
}));
export const scanFeedback = z.discriminatedUnion("kind", [
  z.strictObject({ kind: libraryStatus }),
  z.strictObject({ kind: z.literal("sameDig"), scannedAt: z.iso.datetime() }),
  z.strictObject({ kind: z.literal("previousDig"), scannedAt: z.iso.datetime(), shop: z.string().nullable() }),
]);
export type ScanFeedback = z.infer<typeof scanFeedback>;
export const scanView = z.object({
  id: scanId,
  coverIssue: coverIssue.optional(),
  suggestion: z.object({
    artist: z.string().min(1).max(200),
    title: z.string().min(1).max(200),
    year: z.int().min(1000).max(9999).nullable().optional(),
  }).optional(),
  recognitionProvider: provider.optional(),
  revision: z.uuid(),
  status: z.enum(["identifying", "verifying", "needs_confirmation", "failed", "completed"]),
  candidates: z.array(candidate),
  alternatives: z.array(candidate).max(10).optional(),
  candidateArtwork: candidateArtworkMap.optional(),
  albumId: z.uuid().nullable(),
  verified: candidate.nullable(),
  provisional: albumDetails.optional(),
  feedback: scanFeedback.optional(),
  retry: z.enum(["image", "metadata"]).nullable(),
  retryCandidateId: mbid.optional(),
  error: scanProblem.nullable(),
});
export type ScanView = z.infer<typeof scanView>;
export function retryCandidate(scan: ScanView) {
  if (scan.retry !== "metadata") return;
  // Older drafts lack the selected ID. Only infer it for a single match.
  return scan.candidates.find(item => item.musicbrainzId === scan.retryCandidateId)
    ?? (scan.candidates.length === 1 ? scan.candidates[0] : undefined);
}

export function unidentifiedCover(scan?: ScanView) {
  return scan?.status === "needs_confirmation" && scan.retry === "image" &&
    !scan.candidates.length && scan.coverIssue !== "not_a_cover";
}

export const choices = z.object({
  candidates: z.array(candidate),
  candidateArtwork: candidateArtworkMap.optional(),
});
