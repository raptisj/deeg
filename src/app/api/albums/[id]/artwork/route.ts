import { z } from "zod";
import { getDb } from "@/db";
import { AIError } from "@/server/ai/errors";
import { accountRoute } from "@/server/ai/http";
import { confirmedAlbum } from "@/server/repositories/metadata";
import { albumArtwork } from "@/server/services/artwork";

export const runtime = "nodejs";

export function GET(request: Request, context: RouteContext<"/api/albums/[id]/artwork">) {
  return accountRoute(request, async (owner) => {
    const id = z.uuid().safeParse((await context.params).id).data;
    if (!id || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    const db = getDb();
    const record = await confirmedAlbum(db, owner, id);
    if (!record) throw new AIError("NOT_FOUND");
    return { artworkUrl: record.album.musicbrainzId ? await albumArtwork(db, record.album.musicbrainzId) : null };
  });
}
