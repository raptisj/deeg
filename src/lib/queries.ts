import {
  QueryClient,
  infiniteQueryOptions,
  queryOptions,
} from "@tanstack/react-query";
import { request } from "./api";
import { batchSize, discoveryPage, type DiscoveryPage, type Collection, type LibraryStatus } from "./discovery";
import { relatedResponse } from "./related";

export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
        networkMode: "always",
        refetchOnReconnect: true,
      },
      // Writes should fail immediately offline, never pause and replay on reconnect.
      mutations: { retry: false, gcTime: 0, networkMode: "always" },
    },
  });
}

export function libraryQuery(
  collection: Collection,
  query: string,
  recent: boolean,
  status?: LibraryStatus,
  initialBatches = 1,
  shopId?: string,
) {
  return infiniteQueryOptions({
    queryKey: shopId ? ["shops", "history", shopId, status, initialBatches]
      : ["library", collection, query, recent, status, initialBatches],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (query) params.set("q", query);
      if (!recent && !pageParam) params.set("total", "1");
      // Restore up to five batches per request while keeping normal appends at 20.
      const target = recent ? 3 : pageParam ? batchSize : initialBatches * batchSize;
      const items: DiscoveryPage["items"] = [];
      let cursor = pageParam;
      let total: number | undefined;
      do {
        const limit = Math.min(100, target - items.length);
        if (limit === batchSize) params.delete("limit");
        else params.set("limit", String(limit));
        if (cursor) params.set("cursor", cursor);
        const path = shopId ? "/api/shops/" + shopId + "/scans" : "/api/" + collection;
        const page = await request(path + "?" + params, discoveryPage, { signal });
        total ??= page.total;
        params.delete("total");
        items.push(...page.items);
        cursor = page.nextCursor;
        if (page.items.length < limit) break;
      } while (cursor && items.length < target);
      return { items, nextCursor: cursor, total };
    },
    getNextPageParam: (last) => last.nextCursor,
  });
}

export function relatedQuery(albumId: string) {
  return queryOptions({
    queryKey: ["related", albumId],
    queryFn: ({ signal }) =>
      request(`/api/albums/${albumId}/related`, relatedResponse, { signal }),
  });
}

export async function invalidateLibrary(
  client: QueryClient,
  collection: Collection,
) {
  await Promise.all([
    client.invalidateQueries({ queryKey: collection === "scans" ? ["library"] : ["library", collection] }),
    client.invalidateQueries({ queryKey: ["shops"] }),
    client.invalidateQueries({ queryKey: ["digs"] }),
    client.invalidateQueries({ queryKey: ["related"] }),
  ]);
}
