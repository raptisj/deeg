import { z } from "zod";
import { date, mbid, text } from "./metadata";

export const credit = z.object({
  artistId: mbid, name: text, roleId: mbid,
  role: z.enum(["performer", "producer"]),
  instrumentId: mbid.nullable(), instrument: text.nullable(),
});
export const work = z.object({ workId: mbid, title: text });
export const projection = z.object({
  releaseId: mbid, date, title: text,
  artists: z.array(mbid).min(1).max(100),
  compilation: z.boolean(),
  credits: z.array(credit).max(200),
  tracks: z.array(z.object({
    disc: z.int().positive(), position: z.int().positive(), title: text, recordingId: mbid,
    credits: z.array(credit).max(100), works: z.array(work).max(20),
  })).min(1).max(150),
});
export type Projection = z.infer<typeof projection>;
export const creditView = z.object({
  details: projection.nullable(), stale: z.boolean(), refresh: z.boolean(),
});
export type CreditView = z.infer<typeof creditView>;
