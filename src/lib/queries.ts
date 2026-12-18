import {
  QueryClient,
  infiniteQueryOptions,
  queryOptions,
} from "@tanstack/react-query";
import { request } from "./api";
import { discoveryPage, type Collection, type LibraryStatus } from "./discovery";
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
) {
  return infiniteQueryOptions({
    queryKey: ["library", collection, query, recent, status],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (query) params.set("q", query);
      if (recent) params.set("limit", "3");
      if (pageParam) params.set("cursor", pageParam);
      return request("/api/" + collection + "?" + params, discoveryPage, {
        signal,
      });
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
    client.invalidateQueries({ queryKey: ["library", collection] }),
    client.invalidateQueries({ queryKey: ["related"] }),
  ]);
}
