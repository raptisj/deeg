"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Disc3, Search } from "lucide-react";
import { discoveryPage, type Collection, type DiscoveryPage } from "@/lib/discovery";

const button = "rounded-full border px-4 py-2 text-sm font-semibold hover:bg-white disabled:opacity-50";

export function Library({ collection, recent = false }: { collection: Collection; recent?: boolean }) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision((value) => value + 1), []);
  const history = collection === "scans";

  useEffect(() => {
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    window.addEventListener("scan-saved", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("scan-saved", refresh);
    };
  }, [refresh]);

  return (
    <>
      {!recent && (
        <form role="search" className="my-6 flex flex-wrap gap-2" onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
          refresh();
        }}>
          <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border bg-card px-4 py-3">
            <Search size={18} aria-hidden />
            <input type="search" maxLength={200} value={search} onChange={(event) => setSearch(event.target.value)}
              placeholder="Artist or album" aria-label="Artist or album" className="min-w-0 grow" />
          </label>
          <button className="rounded-full bg-primary px-5 font-semibold text-primary-foreground">Search</button>
          {query && <button className={button} type="button" onClick={() => { setSearch(""); setQuery(""); }}>Clear</button>}
        </form>
      )}
      <Results key={JSON.stringify([collection, query, revision])} history={history} recent={recent} query={query} />
    </>
  );
}

function Results({ history, recent, query }: { history: boolean; recent: boolean; query: string }) {
  const path = history ? "/api/scans" : "/api/bookmarks";
  const [page, setPage] = useState<DiscoveryPage | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const controller = useRef<AbortController | null>(null);

  const fetchPage = useCallback(async (signal: AbortSignal, cursor?: string) => {
    const params = new URLSearchParams();
    if (query) params.set("q", query);
    if (recent) params.set("limit", "3");
    if (cursor) params.set("cursor", cursor);
    const response = await fetch(path + "?" + params, { signal, cache: "no-store" });
    if (!response.ok) throw new Error();
    return discoveryPage.parse(await response.json());
  }, [path, query, recent]);

  const load = useCallback((cursor?: string) => {
    const request = new AbortController();
    controller.current = request;
    fetchPage(request.signal, cursor).then((next) => {
      if (request.signal.aborted) return;
      setPage((prev) => cursor && prev ? { ...next, items: [...prev.items, ...next.items] } : next);
      setError("");
    }).catch(() => {
      if (!request.signal.aborted) setError("Couldn’t load your list. Try again.");
    }).finally(() => {
      if (!request.signal.aborted) setBusy(false);
    });
  }, [fetchPage]);

  useEffect(() => {
    load();
    return () => controller.current?.abort();
  }, [load]);

  async function remove(id: string) {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(path + "/" + id, { method: "DELETE" });
      if (response.status !== 204 && response.status !== 404) throw new Error();
      setPage((prev) => prev && { ...prev, items: prev.items.filter((item) => item.id !== id) });
      setConfirm(null);
    } catch {
      setError("Couldn’t remove this entry. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4" aria-busy={busy}>
      {page?.items.length === 0 && !page.nextCursor && (
        <p role="status" className="rounded-2xl border border-dashed bg-card p-8 text-center text-muted-foreground">
          {query ? "No matches. Try another artist or album." : history ? "Your confirmed scans will appear here." : "Bookmark an album from its details page to save it here."}
        </p>
      )}
      {!!page?.items.length && (
        <ul className="divide-y rounded-2xl border bg-card">
          {page.items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
              <Link href={"/albums/" + item.albumId} className="group flex min-w-0 flex-[1_1_16rem] items-center gap-3">
                <Disc3 aria-hidden className="size-10 shrink-0 rounded-full bg-accent p-2" />
                <div className="min-w-0 wrap-anywhere">
                  <h3 className="text-lg font-bold group-hover:underline">{item.title}</h3>
                  <p>{item.artist}{item.firstReleaseDate && " · " + item.firstReleaseDate.slice(0, 4)}</p>
                  <time className="text-sm text-muted-foreground" dateTime={item.timestamp}>
                    {history ? "Scanned" : "Saved"} {new Date(item.timestamp).toLocaleString()}
                  </time>
                </div>
                {recent && <ArrowUpRight aria-hidden className="ml-auto shrink-0" size={18} />}
              </Link>
              {!recent && (history && confirm === item.id ? (
                <div className="space-y-2">
                  <p className="text-sm">Delete this scan? Bookmarks will stay saved.</p>
                  <button disabled={busy} className={button} onClick={() => setConfirm(null)}>Cancel</button>
                  <button disabled={busy} className={button + " ml-2 text-red-800"} onClick={() => remove(item.id)}>Confirm delete</button>
                </div>
              ) : (
                <button disabled={busy} className={button} aria-label={(history ? "Delete scan of " : "Remove bookmark for ") + item.title}
                  onClick={() => history ? setConfirm(item.id) : remove(item.id)}>
                  {history ? "Delete scan" : "Remove bookmark"}
                </button>
              ))}
            </li>
          ))}
        </ul>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Updating…</p>}
      {!busy && (!page || (page.nextCursor && !recent)) && (
        <button className={button} onClick={() => { setBusy(true); void load(page?.nextCursor ?? undefined); }}>
          {page ? "Load more" : "Retry"}
        </button>
      )}
    </div>
  );
}
