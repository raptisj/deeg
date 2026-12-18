import "server-only";
import { z } from "zod";
import { getDb } from "../../db";
import { parseDiscoveryQuery, saveLibraryItem, savedLibraryItem, updateLibraryItem, type Collection } from "../../lib/discovery";
import { AIError } from "../ai/errors";
import { accountRoute } from "../ai/http";
import { discoveryRepository } from "../repositories/discovery";

export function listDiscovery(request: Request, collection: Collection) {
  return accountRoute(request, async (owner) => {
    const query = parseDiscoveryQuery(new URL(request.url).searchParams);
    if (!query || (collection === "scans" && query.status)) throw new AIError("INVALID_INPUT");
    return discoveryRepository(getDb(), owner).list(collection, query);
  });
}

export function createLibraryItem(request: Request) {
  return accountRoute(request, async (owner, input) => {
    const data = saveLibraryItem.safeParse(input).data;
    if (!data || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    const { row, created } = await discoveryRepository(getDb(), owner).save(data.albumId, data.status);
    return Response.json(serializeItem(row), { status: created ? 201 : 200 });
  });
}

function serializeItem(row: { id: string; albumId: string; status: string; savedAt: Date; updatedAt: Date }) {
  return savedLibraryItem.parse({
    id: row.id, albumId: row.albumId, status: row.status,
    savedAt: row.savedAt.toISOString(), updatedAt: row.updatedAt.toISOString(),
  });
}

export function changeLibraryStatus(request: Request, rawId: string) {
  return accountRoute(request, async (owner, input) => {
    const id = z.uuid().safeParse(rawId).data;
    const data = updateLibraryItem.safeParse(input).data;
    if (!data || !id || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    return serializeItem(await discoveryRepository(getDb(), owner).updateStatus(id, data.status));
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
    if (collection === "library") return repo.removeLibraryItem(id);
    return repo.removeScan(id);
  });
}
