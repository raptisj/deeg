"use client";

import { useSlidingHighlight } from "@/components/ui/sliding-highlight";
import { EditScanShop } from "../shops/picker";
import { ShopSummary } from "../shops/shop-summary";
import { useToast } from "@/components/ui/toast";
import { Button, LoadingButton } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import {
  BackToTop,
  changeView,
  useAlbumOrigin,
  useListPosition,
} from "./list-navigation";
import {
  batchSize,
  libraryStatus,
  listPage,
  listSearch,
} from "@/lib/discovery";
import { useState } from "react";
import { AlbumThumbnail } from "./album-thumbnail";
import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { removeEntry } from "@/lib/api";
import { libraryQuery, invalidateLibrary } from "@/lib/queries";
import type { Collection, DiscoveryPage, LibraryStatus } from "@/lib/discovery";
import { LibraryButton } from "./library-button";
import { formatLibraryTime, useLibraryClock } from "./library-time";

const button = "hover:bg-white disabled:opacity-50";

const row = "flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6";
const album = "flex min-w-0 flex-[1_1_16rem] items-center gap-3";

function AlbumSkeletons({ recent }: { recent: boolean }) {
  return [144, 192, 120].map((width) => (
    <li key={width} aria-hidden="true" className={row}>
      <div className={album + " motion-safe:animate-pulse"}>
        <div className="size-10 shrink-0 rounded-full bg-primary/10" />
        <div className="min-w-0 flex-1 space-y-3 py-1.5">
          <div
            className="h-4 max-w-full rounded bg-primary/15"
            style={{ width }}
          />
          <div className="h-3 w-28 max-w-full rounded bg-primary/10" />
          <div className="h-3 w-44 max-w-full rounded bg-primary/10" />
        </div>
      </div>
      {!recent && (
        <div className="h-10 w-32 rounded-full bg-primary/5 motion-safe:animate-pulse" />
      )}
    </li>
  ));
}

export function Library({
  collection,
  recent = false,
}: {
  collection: Collection;
  recent?: boolean;
}) {
  const params = useSearchParams();
  const status =
    collection === "library"
      ? libraryStatus.safeParse(params.get("status")).data
      : undefined;
  const highlight = useSlidingHighlight(status);
  const query = recent ? "" : listSearch.parse(params.get("q"));
  const page = recent ? 1 : listPage.parse(params.get("page"));
  const client = useQueryClient();

  return (
    <>
      {collection === "library" && (
        <div
          role="group"
          aria-label="Filter library"
          className="mt-5 isolate inline-flex gap-1 rounded-full border bg-card p-1"
        >
          {([undefined, "want", "have"] as const).map((value) => (
            <Button
              key={value ?? "all"}
              size="sm"
              variant="plain"
              aria-pressed={status === value}
              className="relative rounded-full font-semibold aria-pressed:text-primary-foreground motion-safe:transition-colors motion-safe:duration-200 px-5 hover:underline"
              onClick={() => {
                if (status !== value) changeView(query, value);
              }}
            >
              {highlight(status === value)}
              {value === "want" ? "Want" : value === "have" ? "Have" : "All"}
            </Button>
          ))}
        </div>
      )}
      {!recent && (
        <form
          key={query}
          role="search"
          className="my-6 flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const term = listSearch.parse(
              new FormData(event.currentTarget).get("q"),
            );
            if (term === query)
              void client.invalidateQueries({
                queryKey: ["library", collection, query, recent, status],
              });
            else changeView(term, status);
          }}
        >
          <Label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border bg-card px-4 py-3">
            <Search size={18} aria-hidden />
            <Input
              type="search"
              maxLength={200}
              name="q"
              defaultValue={query}
              placeholder="Artist or album"
              aria-label="Artist or album"
              className="min-w-0 grow"
            />
          </Label>
          <Button size="auto" className="px-5">
            Search
          </Button>
          {query && (
            <Button
              variant="outline"
              size="sm"
              className={button}
              type="button"
              onClick={() => changeView("", status)}
            >
              Clear
            </Button>
          )}
        </form>
      )}
      <Results
        key={(status ?? "all") + ":" + query}
        page={page}
        status={status}
        collection={collection}
        recent={recent}
        query={query}
      />
    </>
  );
}

function Results({
  page,
  status,
  collection,
  recent,
  query,
}: {
  collection: Collection;
  recent: boolean;
  page: number;
  query: string;
  status?: LibraryStatus;
}) {
  const history = collection === "scans";
  const now = useLibraryClock();
  const [confirm, setConfirm] = useState<string | null>(null);
  const client = useQueryClient();
  // Appending updates the URL without replacing the active cursor chain.
  const [initialPage] = useState(page);
  const rememberOrigin = useAlbumOrigin();
  const list = useInfiniteQuery(
    libraryQuery(collection, query, recent, status, initialPage),
  );
  const toast = useToast();
  const deletion = useMutation({
    mutationFn: ({ id }: DiscoveryPage["items"][number]) => removeEntry(`/api/${collection}/${id}`),
    onError: () => toast("Couldn’t delete this entry.", "error"),
    onSuccess: (_, item) => {
      toast(item.manualSearch ? "Search deleted." : "Scan deleted.");
      setConfirm(null);
      return invalidateLibrary(client, collection);
    },
  });
  const busy = list.isFetching || deletion.isPending;
  const showSkeletons = list.isLoading || list.isFetchingNextPage;
  const items = list.isRefetchError
    ? undefined
    : list.data?.pages.flatMap((page) => page.items);

  const total = list.data?.pages[0]?.total;
  useListPosition(
    !recent,
    !!items,
    Math.max(1, Math.ceil((items?.length ?? 0) / batchSize)),
  );

  function errorMessage() {
    if (deletion.isError) return "Couldn’t remove this entry. Try again.";
    if (list.isError) return "Couldn’t load your list. Try again.";
    return "";
  }

  function emptyMessage() {
    if (query) return "No matches. Try another artist or album.";
    if (history) return "Your scans and verified searches will appear here.";
    if (status === "want") return "Albums you mark as Want will appear here.";
    if (status === "have") return "Albums you mark as Have will appear here.";
    return "Add an album from its details page to save it here.";
  }

  function renderAction(item: DiscoveryPage["items"][number]) {
    if (recent) return null;
    if (!history) {
      return (
        <LibraryButton
          view={status ?? "all"}
          albumId={item.albumId}
          libraryItemId={item.id}
          title={item.title}
          status={item.status ?? null}
        />
      );
    }
    const removing = deletion.isPending && deletion.variables?.id === item.id;
    if (confirm === item.id) {
      return (
        <div className="space-y-2">
          <p className="text-sm">
            Delete this {item.manualSearch ? "search" : "scan"}? Your library won’t change.
          </p>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            className={button}
            onClick={() => setConfirm(null)}
          >
            Cancel
          </Button>
          <LoadingButton
            loading={removing}
            variant="outline"
            size="sm"
            disabled={busy}
            className={button + " ml-2 text-red-800"}
            onClick={() => deletion.mutate(item)}
          >
            Confirm delete
          </LoadingButton>
        </div>
      );
    }
    return (
      <div className="flex flex-wrap gap-2">
        {!item.manualSearch && <EditScanShop id={item.id} shop={item.shop} />}
        <LoadingButton
          loading={removing}
          variant="outline"
          size="sm"
          disabled={busy}
          className={button}
          aria-label={(item.manualSearch ? "Delete search for " : "Delete scan of ") + item.title}
          onClick={() => setConfirm(item.id)}
        >
          Delete {item.manualSearch ? "search" : "scan"}
        </LoadingButton>
      </div>
    );
  }

  const error = errorMessage();
  return (
    <div className="space-y-4">
      <p role="status" className="sr-only">
        {busy ? "Updating…" : ""}
      </p>
      {items?.length === 0 && !list.hasNextPage && (
        <p
          role="status"
          className="rounded-2xl border border-dashed bg-card p-8 text-center text-muted-foreground"
        >
          {emptyMessage()}
        </p>
      )}
      {(!!items?.length || showSkeletons) && (
        <ul aria-busy={busy} className="divide-y rounded-2xl border bg-card">
          {items?.map((item) => (
            <li key={item.id} className={row}>
              <Link
                href={"/albums/" + item.albumId}
                onNavigate={
                  recent
                    ? undefined
                    : () => rememberOrigin("/albums/" + item.albumId)
                }
                className={
                  "group " + album + (status === "have" ? " basis-0" : "")
                }
              >
                <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl} />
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
                    {item.manualSearch ? "Verified by search" : history ? "Scanned" : "Saved"}{" "}
                    {formatLibraryTime(new Date(item.timestamp), now)}
                  </time>
                  {item.shop &&
                    (history ? (
                      <p className="text-sm font-medium">
                        {item.shop.name} · {item.shop.neighbourhood}
                      </p>
                    ) : (
                      <ShopSummary
                        name={item.shop.name}
                        others={item.otherShops}
                      />
                    ))}
                </div>
                {recent && (
                  <ArrowUpRight
                    aria-hidden
                    className="ml-auto shrink-0"
                    size={18}
                  />
                )}
              </Link>
              {renderAction(item)}
            </li>
          ))}
          {showSkeletons && <AlbumSkeletons recent={recent} />}
        </ul>
      )}
      {!recent && !!items?.length && total !== undefined && (
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Showing {items.length} of {total} {history ? "entries" : "albums"}
        </p>
      )}
      {!recent && <BackToTop />}
      {error && <p role="alert">{error}</p>}
      {!showSkeletons && (list.isError || (list.hasNextPage && !recent)) && (
        <Button
          variant="outline"
          size="sm"
          className={button}
          disabled={busy}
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
