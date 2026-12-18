import { z } from "zod";
import { date, text } from "./metadata";

export type Collection = "scans" | "bookmarks";
export const saveBookmark = z.strictObject({ albumId: z.uuid() });
export const savedBookmark = saveBookmark.extend({ id: z.uuid(), savedAt: z.iso.datetime() });
export const discoveryItem = z.strictObject({
  id: z.uuid(), albumId: z.uuid(), title: text, artist: text,
  artworkUrl: z.templateLiteral(["https://coverartarchive.org/release-group/", z.uuid(), "/front-500"]).nullable(),
  firstReleaseDate: date.nullable(), timestamp: z.iso.datetime(),
});
export const discoveryPage = z.strictObject({
  items: z.array(discoveryItem).max(100), nextCursor: z.string().max(80).nullable(),
});
export type DiscoveryPage = z.infer<typeof discoveryPage>;

const cursor = z.string().max(80).transform((value) => value.split("~"))
  .pipe(z.tuple([z.iso.datetime({ precision: 6 }).refine((value) => !value.startsWith("0000-")), z.uuid()]));
const query = z.strictObject({
  cursor: cursor.optional(),
  q: text.max(200).optional(),
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.int().max(100)).default(20),
});
export type DiscoveryQuery = z.output<typeof query>;

export function parseDiscoveryQuery(params: URLSearchParams) {
  if (new Set(params.keys()).size !== params.size) return undefined;
  return query.safeParse(Object.fromEntries(params)).data;
}
