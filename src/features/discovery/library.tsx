"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Disc3, Search } from "lucide-react";
import { removeEntry } from "@/lib/api";
import { libraryQuery, invalidateLibrary } from "@/lib/queries";
import type { Collection } from "@/lib/discovery";

const button = "hover:bg-white disabled:opacity-50";

export function Library({
  collection,
  recent = false,
}: {
  collection: Collection;
  recent?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const client = useQueryClient();

  return (
    <>
      {!recent && (
        <form
          role="search"
          className="my-6 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const term = search.trim();
            if (term === query)
              void client.invalidateQueries({
                queryKey: libraryQuery(collection, query, recent).queryKey,
              });
            else setQuery(term);
          }}
        >
          <Label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border bg-card px-4 py-3">
            <Search size={18} aria-hidden />
            <Input
              type="search"
              maxLength={200}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Artist or album"
              aria-label="Artist or album"
              className="min-w-0 grow"
            />
          </Label>
          <Button size="auto" className="px-5">
            Search
          </Button>
          {query && (
            <Button variant="outline" size="sm"
              className={button}
              type="button"
              onClick={() => {
                setSearch("");
                setQuery("");
              }}
            >
              Clear
            </Button>
          )}
        </form>
      )}
      <Results
        key={query}
        collection={collection}
        recent={recent}
        query={query}
      />
    </>
  );
}

function Results({
  collection,
  recent,
  query,
}: {
  collection: Collection;
  recent: boolean;
  query: string;
}) {
  const history = collection === "scans";
  const [confirm, setConfirm] = useState<string | null>(null);
  const client = useQueryClient();
  const list = useInfiniteQuery(libraryQuery(collection, query, recent));
  const deletion = useMutation({
    mutationFn: (id: string) => removeEntry(`/api/${collection}/${id}`),
    onSuccess: () => {
      setConfirm(null);
      return invalidateLibrary(client, collection);
    },
  });
  const busy = list.isFetching || deletion.isPending;
  const items = list.isRefetchError
    ? undefined
    : list.data?.pages.flatMap((page) => page.items);
  const error = deletion.isError
    ? "Couldn’t remove this entry. Try again."
    : list.isError
      ? "Couldn’t load your list. Try again."
      : "";

  return (
    <div className="space-y-4" aria-busy={busy}>
      {items?.length === 0 && !list.hasNextPage && (
        <p
          role="status"
          className="rounded-2xl border border-dashed bg-card p-8 text-center text-muted-foreground"
        >
          {query
            ? "No matches. Try another artist or album."
            : history
              ? "Your confirmed scans will appear here."
              : "Bookmark an album from its details page to save it here."}
        </p>
      )}
      {!!items?.length && (
        <ul className="divide-y rounded-2xl border bg-card">
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6"
            >
              <Link
                href={"/albums/" + item.albumId}
                className="group flex min-w-0 flex-[1_1_16rem] items-center gap-3"
              >
                <Disc3
                  aria-hidden
                  className="size-10 shrink-0 rounded-full bg-accent p-2"
                />
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="text-lg font-bold group-hover:underline">
                    {item.title}
                  </h3>
                  <p>
                    {item.artist}
                    {item.firstReleaseDate &&
                      " · " + item.firstReleaseDate.slice(0, 4)}
                  </p>
                  <time
                    className="text-sm text-muted-foreground"
                    dateTime={item.timestamp}
                  >
                    {history ? "Scanned" : "Saved"}{" "}
                    {new Date(item.timestamp).toLocaleString()}
                  </time>
                </div>
                {recent && (
                  <ArrowUpRight
                    aria-hidden
                    className="ml-auto shrink-0"
                    size={18}
                  />
                )}
              </Link>
              {!recent &&
                (history && confirm === item.id ? (
                  <div className="space-y-2">
                    <p className="text-sm">
                      Delete this scan? Bookmarks will stay saved.
                    </p>
                    <Button variant="outline" size="sm"
                      disabled={busy}
                      className={button}
                      onClick={() => setConfirm(null)}
                    >
                      Cancel
                    </Button>
                    <Button variant="outline" size="sm"
                      disabled={busy}
                      className={button + " ml-2 text-red-800"}
                      onClick={() => deletion.mutate(item.id)}
                    >
                      Confirm delete
                    </Button>
                  </div>
                ) : (
                  <Button variant="outline" size="sm"
                    disabled={busy}
                    className={button}
                    aria-label={
                      (history ? "Delete scan of " : "Remove bookmark for ") +
                      item.title
                    }
                    onClick={() =>
                      history ? setConfirm(item.id) : deletion.mutate(item.id)
                    }
                  >
                    {history ? "Delete scan" : "Remove bookmark"}
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Updating…</p>}
      {!busy && (list.isError || (list.hasNextPage && !recent)) && (
        <Button variant="outline" size="sm"
          className={button}
          onClick={() =>
            list.isError && !list.isFetchNextPageError
              ? list.refetch()
              : list.fetchNextPage()
          }
        >
          {list.isError ? "Retry" : "Load more"}
        </Button>
      )}
    </div>
  );
}
