import { z } from "zod";
import { mbid, text } from "./metadata";
import { artworkUrl } from "./discovery";
import { work } from "./credits";

const connection = z.strictObject({
  currentRelease: mbid, otherRelease: mbid,
  people: z.array(z.strictObject({ artistId: mbid, name: text, role: z.enum(["performer", "producer"]) })).max(3),
  works: z.array(work).max(2),
}).refine(value => value.currentRelease !== value.otherRelease && value.people.length + value.works.length > 0 &&
  new Set(value.people.map(p => p.artistId)).size === value.people.length);

export type Connection = z.infer<typeof connection>;
export function qualifies(value: Connection) {
  return value.works.length > 0 || (value.people.length >= 2 && value.people.some(p => p.role === "performer"));
}

export const relatedResponse = z.strictObject({
  items: z.array(z.strictObject({
    albumId: z.uuid(), title: text, artist: text, artworkUrl: artworkUrl.optional(),
    sharedTags: z.array(z.strictObject({
      category: z.enum(["genre", "mood", "musical characteristic", "instrumentation"]),
      name: z.string().min(1).max(240),
    })).max(4),
    connection: connection.optional(),
    decade: z.int().nullable(),
    sameCredit: z.boolean(),
    scannedAt: z.iso.datetime().nullable(), savedAt: z.iso.datetime().nullable(),
  }).refine(item => !!item.scannedAt || !!item.savedAt)
    .refine(item => item.sharedTags.length >= 2 ||
      (item.sharedTags.length === 0 && item.connection && qualifies(item.connection)))).max(3)
    .refine(items => new Set(items.map(item => item.albumId)).size === items.length),
});
export type RelatedResponse = z.infer<typeof relatedResponse>;
