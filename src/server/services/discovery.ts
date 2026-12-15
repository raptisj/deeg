import "server-only";
import { z } from "zod";
import { getDb } from "../../db";
import { parseDiscoveryQuery, saveBookmark, savedBookmark, type Collection } from "../../lib/discovery";
import { AIError } from "../ai/errors";
import { accountRoute } from "../ai/http";
import { discoveryRepository } from "../repositories/discovery";

export function listDiscovery(request: Request, collection: Collection) {
  return accountRoute(request, async (owner) => {
    const query = parseDiscoveryQuery(new URL(request.url).searchParams);
    if (!query) throw new AIError("INVALID_INPUT");
    return discoveryRepository(getDb(), owner).list(collection, query);
  });
}

export function createBookmark(request: Request) {
  return accountRoute(request, async (owner, input) => {
    const data = saveBookmark.safeParse(input).data;
    if (!data || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    const { row, created } = await discoveryRepository(getDb(), owner).save(data.albumId);
    const bookmark = savedBookmark.parse({ id: row.id, albumId: row.albumId, savedAt: row.savedAt.toISOString() });
    return Response.json(bookmark, { status: created ? 201 : 200 });
  });
}

export function removeDiscovery(request: Request, collection: Collection, rawId: string) {
  return accountRoute(request, async (owner) => {
    const id = z.uuid().safeParse(rawId).data;
    if (!id || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    // Next.js can supply an empty stream for a bodyless DELETE.
    if (request.body) {
      const reader = request.body.getReader();
      if (!(await reader.read()).done) {
        await reader.cancel();
        throw new AIError("INVALID_INPUT");
      }
    }
    const repo = discoveryRepository(getDb(), owner);
    if (collection === "bookmarks") return repo.removeBookmark(id);
    return repo.removeScan(id);
  });
}
