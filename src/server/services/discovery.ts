import "server-only";
import { mbid } from "../../lib/metadata";
import { track } from "../analytics";
import { shopRepository } from "../repositories/shops";
import { assignSavedShop, editShop } from "../../lib/shops";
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

const libraryInput = saveLibraryItem.extend({ musicbrainzId: mbid.optional() });

export function createLibraryItem(request: Request) {
  return accountRoute(request, async (owner, input) => {
    const data = libraryInput.safeParse(input).data;
    if (!data || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    const { row, created } = await discoveryRepository(getDb(), owner).save(data.albumId, data.status, data.musicbrainzId);
    if (created) track(owner, "Album saved", { status: row.status });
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
    const row = await discoveryRepository(getDb(), owner).updateStatus(id, data.status);
    if (row.previous !== row.status) track(owner, "Library status changed", { status: row.status });
    return serializeItem(row);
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
    if (collection === "library") {
      await repo.removeLibraryItem(id);
      track(owner, "Album removed");
      return;
    }
    return repo.removeScan(id);
  });
}

export function listShops(request: Request) {
  return accountRoute(request, owner => {
    if (new URL(request.url).search) throw new AIError("INVALID_INPUT");
    return shopRepository(getDb(), owner).list();
  });
}

export function changeScanShop(request: Request, rawId: string) {
  return accountRoute(request, async (owner, input) => {
    const id = z.uuid().safeParse(rawId).data;
    const data = editShop.safeParse(input).data;
    if (!id || !data || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    await shopRepository(getDb(), owner).edit(id, data.shopId);
    return data;
  });
}

export function listShopScans(request: Request, rawId: string) {
  return accountRoute(request, owner => {
    const id = z.uuid().safeParse(rawId).data;
    const query = parseDiscoveryQuery(new URL(request.url).searchParams);
    if (!id || !query || query.status === "have" || query.q) throw new AIError("INVALID_INPUT");
    return discoveryRepository(getDb(), owner).list("scans", query, id);
  });
}

export function assignAlbumShop(request: Request, rawId: string) {
  return accountRoute(request, async (owner, input) => {
    const id = z.uuid().safeParse(rawId).data;
    const data = assignSavedShop.safeParse(input).data;
    if (!id || !data || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    await shopRepository(getDb(), owner).assignSaved(id, data.libraryItemId, data.shopId);
    return { shopId: data.shopId };
  });
}

export function listAlbumShops(request: Request, rawId: string) {
  return accountRoute(request, owner => {
    const id = z.uuid().safeParse(rawId).data;
    if (!id || new URL(request.url).search) throw new AIError("INVALID_INPUT");
    return shopRepository(getDb(), owner).forAlbum(id);
  });
}
