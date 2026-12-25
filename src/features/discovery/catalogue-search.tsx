"use client";

import { useState } from "react";
import { Dialog } from "radix-ui";
import { Search, X } from "lucide-react";
import { useMutation, useQuery } from "@tanstack/react-query";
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

function message(error: unknown) {
  return error instanceof ApiError ? error.message : "Couldn’t load albums. Check your connection and try again.";
}

function AlbumRow({ album, children }: { album: Candidate; children: React.ReactNode }) {
  return (
    <li className="flex items-center justify-between gap-3 border-b py-3">
      <div className="min-w-0 wrap-anywhere">
        <p className="font-semibold">{album.title}</p>
        <p className="text-sm text-muted-foreground">
          {album.artist}{album.firstReleaseDate && " · " + album.firstReleaseDate.slice(0, 4)}
        </p>
      </div>
      {children}
    </li>
  );
}

function Verified({ album, owner }: { album: CatalogueAlbum; owner: string }) {
  return (
    <AlbumRow album={album}>
      <LibraryButton
        view="all" title={album.title} albumId={album.albumId}
        status={album.status} libraryItemId={album.libraryItemId}
        catalogue={{ owner, musicbrainzId: album.musicbrainzId }}
      />
    </AlbumRow>
  );
}

function MoreResults({ owner, q, local }: { owner: string; q: string; local: CatalogueAlbum[] }) {
  const more = useQuery({
    queryKey: ["more-albums", owner, q],
    queryFn: ({ signal }) => request("/api/albums/search?" + new URLSearchParams({ q }), choices, { signal }),
    enabled: false,
  });
  const unique = new Map((more.data?.candidates ?? []).map(item => [item.musicbrainzId, item]));
  for (const album of local) unique.delete(album.musicbrainzId);
  const ids = [...unique.keys()];
  const known = useQuery({
    queryKey: ["library", "library", "catalogue-ids", owner, ids],
    queryFn: ({ signal }) => lookup(owner, { ids }, signal),
    enabled: ids.length > 0,
  });
  const verify = useMutation({
    mutationFn: (musicbrainzId: string) => lookup(owner, { q, musicbrainzId }),
    onSuccess: () => known.refetch(),
  });

  if (!more.isSuccess) return (
    <div className="space-y-2">
      {more.error && <p role="alert">{message(more.error)}</p>}
      <LoadingButton variant="outline" loading={more.isFetching} onClick={() => void more.refetch()}>
        Search MusicBrainz for more
      </LoadingButton>
    </div>
  );
  if (!ids.length) return <p role="status">No additional matches on MusicBrainz.</p>;
  if (known.error) return <Button variant="outline" onClick={() => void known.refetch()}>Retry Library check</Button>;
  if (!known.data) return <p role="status">Checking your Library…</p>;
  return (
    <section>
      <h3 className="font-semibold">More from MusicBrainz</h3>
      <p className="text-sm text-muted-foreground">Verify a match before adding it to your Library.</p>
      {verify.error && <p role="alert">{message(verify.error)}</p>}
      <ul>
        {ids.map(id => {
          const album = known.data.find(item => item.musicbrainzId === id);
          if (album) return <Verified key={id} owner={owner} album={album} />;
          const item = unique.get(id)!;
          return (
            <AlbumRow key={id} album={item}>
              <LoadingButton variant="outline" size="sm" disabled={verify.isPending}
                loading={verify.isPending && verify.variables === id}
                aria-label={"Verify " + item.title + " by " + item.artist}
                onClick={() => verify.mutate(id)}>Verify</LoadingButton>
            </AlbumRow>
          );
        })}
      </ul>
    </section>
  );
}

function SearchForm({ owner }: { owner: string }) {
  const [q, setQuery] = useState("");
  const local = useQuery({
    queryKey: ["library", "library", "catalogue", owner, q],
    queryFn: ({ signal }) => lookup(owner, { q }, signal),
    enabled: !!q,
  });
  return (
    <>
      <form role="search" className="flex gap-2" onSubmit={event => {
        event.preventDefault();
        const term = String(new FormData(event.currentTarget).get("q")).trim();
        if (!term) return;
        if (term === q) void local.refetch();
        else setQuery(term);
      }}>
        <Input name="q" type="search" required maxLength={200} placeholder="Artist or album"
          aria-label="Artist or album" className="flex-1 rounded-xl border border-muted-foreground px-3" />
        <LoadingButton loading={local.isFetching}>Search</LoadingButton>
      </form>
      {local.error ? <p role="alert">{message(local.error)}</p> : local.data && (
        <>
          <section>
            <p role="status" className="text-sm text-muted-foreground wrap-anywhere">
              {local.data.length ? "Deeg catalogue" : "No Deeg matches"} for “{q}”
              {local.data.length === 20 && " · First 20 results"}
            </p>
            <ul>{local.data.map(album => <Verified key={album.musicbrainzId} owner={owner} album={album} />)}</ul>
          </section>
          <MoreResults key={q} owner={owner} q={q} local={local.data} />
        </>
      )}
    </>
  );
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
          <Dialog.Content className="fixed top-1/2 left-1/2 z-50 max-h-[88dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-auto rounded-2xl bg-card p-5 text-left shadow-xl">
            <div>
              <Dialog.Title className="pr-10 text-xl font-bold">Search by artist or album</Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                Save to your Library without using a scan or changing your dig.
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
