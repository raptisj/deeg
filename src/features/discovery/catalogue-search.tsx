"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, LoadingButton } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, jsonBody, request } from "@/lib/api";
import { catalogueResults, type CatalogueAlbum } from "@/lib/catalogue";
import { choices } from "@/lib/scans";
import type { Candidate } from "@/lib/metadata";
import { LibraryButton } from "./library-button";

function lookup(owner: string, data: object, signal?: AbortSignal) {
  const options = jsonBody(data);
  const headers = new Headers(options.headers);
  headers.set("X-Expected-Account", owner);
  return request("/api/albums/catalogue", catalogueResults, { ...options, method: "POST", headers, signal });
}

function AlbumRow({ album, children, verified }: { album: Candidate; children: React.ReactNode; verified?: boolean }) {
  return (
    <li className="flex items-center justify-between gap-3 border-b py-3">
      <div className="min-w-0 wrap-anywhere">
        <p className="font-semibold">{album.title}</p>
        <p className="text-sm text-muted-foreground">
          {album.artist}{album.firstReleaseDate && " · " + album.firstReleaseDate.slice(0, 4)}
        </p>
        {verified && <p className="text-sm font-medium">Added to History</p>}
      </div>
      {children}
    </li>
  );
}

function Verified({ album: initial, owner }: { album: CatalogueAlbum; owner: string }) {
  const { data: album } = useQuery({
    queryKey: ["library", "library", "verified", owner, initial.musicbrainzId],
    initialData: initial,
    staleTime: Infinity,
    queryFn: async ({ signal }) => {
      const [updated] = await lookup(owner, { ids: [initial.musicbrainzId] }, signal);
      return updated ?? initial;
    },
  });
  return (
    <AlbumRow album={album} verified>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Link href={"/albums/" + album.albumId} className="text-sm underline">Open album</Link>
        <LibraryButton
          view="all" title={album.title} albumId={album.albumId}
          status={album.status} libraryItemId={album.libraryItemId}
          catalogue={{ owner, musicbrainzId: album.musicbrainzId }}
        />
      </div>
    </AlbumRow>
  );
}

function Results({ owner, q, verificationId }: { owner: string; q: string; verificationId: string }) {
  const client = useQueryClient();
  const [verified, setVerified] = useState(new Map<string, CatalogueAlbum>());
  const local = useQuery({
    queryKey: ["catalogue", owner, q],
    queryFn: ({ signal }) => lookup(owner, { q }, signal),
    refetchOnWindowFocus: false,
  });
  const remote = useQuery({
    queryKey: ["more-albums", owner, q],
    queryFn: ({ signal }) => request("/api/albums/search?" + new URLSearchParams({ q }), choices, { signal }),
    refetchOnWindowFocus: false,
  });
  const verify = useMutation({
    mutationFn: async (musicbrainzId: string) => {
      const [album] = await lookup(owner, { q, musicbrainzId, verificationId });
      if (album?.musicbrainzId !== musicbrainzId) throw new Error("Missing match");
      return album;
    },
    onSuccess: album => {
      setVerified(previous => new Map(previous).set(album.musicbrainzId, album));
      return client.invalidateQueries({ queryKey: ["library", "scans"] });
    },
  });
  const matches = new Map<string, Candidate>();
  for (const album of [...(local.data ?? []), ...(remote.data?.candidates ?? [])]) {
    if (!matches.has(album.musicbrainzId)) matches.set(album.musicbrainzId, album);
  }
  const loading = local.isFetching || remote.isFetching;
  const failed = local.isError || remote.isError;
  return (
    <div className="min-h-16 overflow-y-auto overscroll-contain">
      {loading && <p role="status">Searching…</p>}
      {!loading && failed && (
        <p role="alert" className="text-sm">
          {matches.size ? "Some results couldn’t load." : "Couldn’t load albums."}{" "}
          <Button variant="link" size="auto" onClick={() => {
            if (local.isError) void local.refetch();
            if (remote.isError) void remote.refetch();
          }}>Try again</Button>
        </p>
      )}
      {!loading && !failed && !matches.size && <p role="status">No matches. Try another artist or album.</p>}
      <ul>
        {[...matches].map(([id, item]) => {
          const album = verified.get(id);
          if (album) return <Verified key={id} owner={owner} album={album} />;
          const selected = verify.variables === id;
          return (
            <AlbumRow key={id} album={item}>
              <div className="text-right">
                <LoadingButton variant="outline" size="sm" disabled={verify.isPending}
                  loading={verify.isPending && selected}
                  aria-label={"Verify " + item.title + " by " + item.artist}
                  onClick={() => verify.mutate(id)}>Verify</LoadingButton>
                {selected && verify.isError && <p role="alert" className="text-sm">
                  {verify.error instanceof ApiError && verify.error.code === "RATE_LIMIT"
                    ? "Too many searches. Try again in a minute." : "Couldn’t verify this album. Try again."}
                </p>}
              </div>
            </AlbumRow>
          );
        })}
      </ul>
      {verify.isSuccess && <p role="status" className="sr-only">{verify.data.title} added to History.</p>}
    </div>
  );
}

function SearchForm({ owner }: { owner: string }) {
  const [search, setSearch] = useState<{ q: string; verificationId: string }>();
  return (
    <>
      <form role="search" className="flex shrink-0 gap-2" onSubmit={event => {
        event.preventDefault();
        const q = String(new FormData(event.currentTarget).get("q")).trim();
        if (q) setSearch({ q, verificationId: crypto.randomUUID() });
      }}>
        <Input name="q" type="search" required maxLength={200} placeholder="Artist or album"
          aria-label="Artist or album" className="flex-1 rounded-xl border border-muted-foreground px-3" />
        <Button type="submit">Search</Button>
      </form>
      {search && <Results key={search.verificationId} owner={owner} {...search} />}
    </>
  );
}

// A keyboard can pan and shrink the visible area while fixed positioning
// still uses the layout viewport. Subscribe only while this portal is mounted.
function followViewport(dialog: HTMLDivElement | null) {
  const viewport = window.visualViewport;
  if (!dialog || !viewport) return;
  const update = () => {
    const { offsetTop, height } = viewport;
    dialog.style.setProperty("--search-top", `${offsetTop + 16}px`);
    dialog.style.setProperty("--search-center", `${offsetTop + height / 2}px`);
    dialog.style.setProperty("--search-height", `${height}px`);
    dialog.toggleAttribute("data-compact", height < 400);
  };
  update();
  viewport.addEventListener("resize", update);
  viewport.addEventListener("scroll", update);
  return () => {
    viewport.removeEventListener("resize", update);
    viewport.removeEventListener("scroll", update);
  };
}

export function CatalogueSearch({ owner, online }: { owner: string; online: boolean }) {
  return (
    <div className="w-full">
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button type="button" variant="link" size="auto" disabled={!online}
            className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-muted-foreground">
            <Search aria-hidden size={16} /> Search by artist or album
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
          <Dialog.Content
            ref={followViewport}
            className="group fixed top-[var(--search-top,1rem)] left-1/2 z-50 flex max-h-[calc(var(--search-height,100dvh)-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 flex-col gap-4 overflow-y-auto overscroll-contain rounded-2xl bg-card p-5 text-left shadow-xl data-compact:gap-2 data-compact:p-3 md:top-[var(--search-center,50%)] md:max-h-[min(88dvh,calc(var(--search-height,100dvh)-2rem))] md:-translate-y-1/2"
          >
            <div className="shrink-0">
              <Dialog.Title className="pr-10 text-xl font-bold">Search by artist or album</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted-foreground group-data-compact:sr-only">
                Verify to add an album to History for free. Opening it can use a daily scan or incur charges for new insights.
              </Dialog.Description>
            </div>
            <SearchForm owner={owner} />
            <Dialog.Close asChild>
              <Button variant="plain" size="icon" aria-label="Close search" className="absolute top-3 right-3"><X aria-hidden /></Button>
            </Dialog.Close>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
