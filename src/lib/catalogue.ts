import { z } from "zod";
import { candidate, mbid, text } from "./metadata";
import { libraryStatus } from "./discovery";

const query = z.strictObject({ q: text.max(200) });
export const catalogueInput = z.union([
  query,
  z.strictObject({ ids: z.array(mbid).min(1).max(10) }),
  query.extend({ musicbrainzId: mbid, verificationId: z.uuid().optional() }),
]);

export const catalogueResults = z.array(candidate.extend({
  albumId: z.uuid(),
  libraryItemId: z.uuid().nullable(),
  status: libraryStatus.nullable(),
})).max(20);
export type CatalogueAlbum = z.infer<typeof catalogueResults>[number];
