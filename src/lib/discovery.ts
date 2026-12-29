import { z } from "zod";
import { shopLabel } from "./shops";
import { date, text } from "./metadata";

export type Collection = "scans" | "library";
export const libraryStatus = z.enum(["want", "have"]);
export type LibraryStatus = z.infer<typeof libraryStatus>;
export const updateLibraryItem = z.strictObject({ status: libraryStatus });
export const saveLibraryItem = updateLibraryItem.extend({ albumId: z.uuid() });
export const savedLibraryItem = saveLibraryItem.extend({ id: z.uuid(), savedAt: z.iso.datetime(), updatedAt: z.iso.datetime() });
export const artworkUrl = z.templateLiteral(["https://coverartarchive.org/release-group/", z.uuid(), "/front-500"]).nullable();
export const candidateArtworkMap = z.record(z.uuid(), artworkUrl);
export const albumArtworkResponse = z.strictObject({ artworkUrl });
export const discoveryItem = z.strictObject({
  id: z.uuid(), albumId: z.uuid(), title: text, artist: text,
  status: libraryStatus.optional(),
  shop: shopLabel.nullish(),
  manualSearch: z.boolean().optional(),
  otherShops: z.int().nonnegative().optional(),
  artworkUrl,
  firstReleaseDate: date.nullable(), timestamp: z.iso.datetime(),
});
export const batchSize = 20;
export const listPage = z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).catch(1);
export const listSearch = text.max(200).catch("");
export const discoveryPage = z.strictObject({
  total: z.int().nonnegative().optional(),
  items: z.array(discoveryItem).max(100), nextCursor: z.string().max(80).nullable(),
});
export type DiscoveryPage = z.infer<typeof discoveryPage>;

const cursor = z.string().max(80).transform((value) => value.split("~"))
  .pipe(z.tuple([z.iso.datetime({ precision: 6 }).refine((value) => !value.startsWith("0000-")), z.uuid()]));
const query = z.strictObject({
  status: libraryStatus.optional(),
  total: z.literal("1").optional(),
  cursor: cursor.optional(),
  q: text.max(200).optional(),
  limit: z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.int().max(100)).default(batchSize),
});
export type DiscoveryQuery = z.output<typeof query>;

export function parseDiscoveryQuery(params: URLSearchParams) {
  if (new Set(params.keys()).size !== params.size) return undefined;
  return query.safeParse(Object.fromEntries(params)).data;
}
