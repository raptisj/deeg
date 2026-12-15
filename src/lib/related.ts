import { z } from "zod";
import { text } from "./metadata";

export const relatedResponse = z.strictObject({
  items: z.array(z.strictObject({
    albumId: z.uuid(), title: text, artist: text,
    explanation: z.string().min(1).max(1200),
    scannedAt: z.iso.datetime().nullable(), savedAt: z.iso.datetime().nullable(),
  }).refine((item) => !!item.scannedAt || !!item.savedAt)).max(3),
});
export type RelatedResponse = z.infer<typeof relatedResponse>;
