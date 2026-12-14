import { z } from "zod";

export const mbid = z.uuid().transform((id) => id.toLowerCase());
export const text = z.string().trim().min(1).max(500).regex(/^[^\p{Cc}]+$/u);
const term = text.max(200);
export const searchInput = z.union([
  z.strictObject({ q: term }),
  z.strictObject({ artist: term, title: term }),
]);
export type SearchInput = z.infer<typeof searchInput>;

export const date = z.union([
  z.string().regex(/^\d{4}(-(?:0[1-9]|1[0-2]))?$/),
  z.iso.date(),
]);
export const candidate = z.strictObject({
  musicbrainzId: mbid,
  title: text,
  artist: text,
  firstReleaseDate: date.nullable(),
});
export type Candidate = z.infer<typeof candidate>;
