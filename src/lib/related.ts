import { z } from "zod";
import { text } from "./metadata";

export const relatedResponse = z.strictObject({
  items: z.array(z.strictObject({
    albumId: z.uuid(), title: text, artist: text,
    sharedTags: z.array(z.strictObject({
      category: z.enum(["genre", "mood", "musical characteristic", "instrumentation"]),
      name: z.string().min(1).max(240),
    })).min(2).max(4),
    decade: z.int().nullable(),
    sameCredit: z.boolean(),
    scannedAt: z.iso.datetime().nullable(), savedAt: z.iso.datetime().nullable(),
  }).refine((item) => !!item.scannedAt || !!item.savedAt)).max(3),
});
export type RelatedResponse = z.infer<typeof relatedResponse>;
