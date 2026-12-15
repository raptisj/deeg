"use client";

import Link from "next/link";
import { ArrowUpRight, Bookmark, History } from "lucide-react";
import { useEffect, useState } from "react";
import { relatedResponse, type RelatedResponse } from "@/lib/related";

export function Related({ albumId, hasInsights }: { albumId: string; hasInsights: boolean }) {
  const [results, setResults] = useState<RelatedResponse>();
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!hasInsights) return;
    let controller: AbortController | undefined;
    async function load() {
      controller?.abort();
      controller = new AbortController();
      const { signal } = controller;
      try {
        const response = await fetch(`/api/albums/${albumId}/related`, { cache: "no-store", signal });
        if (!response.ok) throw new Error();
        const data = relatedResponse.parse(await response.json());
        if (!signal.aborted) {
          setResults(data);
          setFailed(false);
        }
      } catch {
        if (!signal.aborted) setFailed(true);
      }
    }
    void load();
    window.addEventListener("focus", load);
    return () => {
      controller?.abort();
      window.removeEventListener("focus", load);
    };
  }, [albumId, hasInsights, revision]);

  return (
    <section className="mt-9" aria-labelledby="related-heading">
      <h2 id="related-heading" className="text-xl font-bold">Related discoveries</h2>
      <div className="mt-3" aria-live="polite">
        {!hasInsights ? (
          <p>Connections appear when this album and others in your history or bookmarks have AI insights.</p>
        ) : failed ? (
          <p>Couldn’t load related albums. <button className="font-semibold underline" onClick={() => {
            setFailed(false);
            setResults(undefined);
            setRevision((value) => value + 1);
          }}>Retry</button></p>
        ) : !results ? (
          <p>Checking your history and bookmarks…</p>
        ) : !results.items.length ? (
          <p>No close matches yet among your scanned or bookmarked albums with AI insights.</p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {results.items.map((item) => {
              const date = item.savedAt ?? item.scannedAt!;
              const Icon = item.savedAt ? Bookmark : History;
              return (
                <li key={item.albumId} className="min-w-0">
                  <Link href={"/albums/" + item.albumId}
                    className="group flex h-full flex-col rounded-2xl border bg-card p-5 wrap-anywhere hover:border-foreground">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-bold group-hover:underline">{item.title}</h3>
                      <ArrowUpRight aria-hidden className="shrink-0" size={20} />
                    </div>
                    <p>{item.artist}</p>
                    <p className="my-4 text-sm leading-relaxed">{item.explanation}</p>
                    <div className="mt-auto flex items-center gap-2 text-sm text-muted-foreground">
                      <Icon aria-hidden size={16} />
                      {item.savedAt ? "Saved" : "Scanned"}
                      <time dateTime={date}>{new Date(date).toLocaleDateString()}</time>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
