import { z } from "zod";
import { candidate, date, mbid, text } from "../../lib/metadata";
export { candidate, mbid, searchInput, type Candidate, type SearchInput } from "../../lib/metadata";

const credit = z.object({
  name: text,
  joinphrase: z.string().max(100).default(""),
});
export const releaseGroup = z.object({
  id: mbid,
  title: text,
  "artist-credit": z.array(credit).min(1).max(100),
  "first-release-date": z.union([date, z.literal("")]).nullish(),
}).transform((group) => ({
  musicbrainzId: group.id,
  title: group.title,
  artist: group["artist-credit"].map((item) => item.name + item.joinphrase).join(""),
  firstReleaseDate: group["first-release-date"] || null,
})).pipe(candidate);

export const searchResult = z.object({ "release-groups": z.array(releaseGroup).max(10) });

const errors = {
  UNAUTHORIZED: [401, "Sign in to continue."],
  INVALID_INPUT: [400, "Provide q or both artist and title."],
  NOT_FOUND: [404, "Release group not found."],
  MISMATCH: [409, "The release group does not match the candidate."],
  RATE_LIMIT: [429, "Too many searches. Try again later."],
  INVALID_RESPONSE: [502, "Invalid metadata response."],
  UNAVAILABLE: [503, "Metadata service unavailable."],
  TIMEOUT: [504, "Metadata request timed out."],
} as const;

export class MetadataError extends Error {
  constructor(readonly code: keyof typeof errors) {
    super(errors[code][1]);
  }
  get status() { return errors[this.code][0]; }
  get retryable() { return this.status === 429 || this.status >= 503; }
}
