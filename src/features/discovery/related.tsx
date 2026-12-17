"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowUpRight, Bookmark, History } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { relatedQuery } from "@/lib/queries";

export function Related({
  albumId,
  hasInsights,
}: {
  albumId: string;
  hasInsights: boolean;
}) {
  const {
    data: results,
    isError,
    refetch,
  } = useQuery({ ...relatedQuery(albumId), enabled: hasInsights });

  return (
    <section className="mt-9" aria-labelledby="related-heading">
      <h2 id="related-heading" className="text-xl font-bold">
        Related discoveries
      </h2>
      <div className="mt-3" aria-live="polite">
        {!hasInsights ? (
          <p>
            Connections appear when this album and others in your history or
            bookmarks have AI insights.
          </p>
        ) : isError ? (
          <p>
            Couldn’t load related albums.{" "}
            <Button variant="link" size="auto"
              className="font-semibold"
              onClick={() => refetch()}
            >
              Retry
            </Button>
          </p>
        ) : !results ? (
          <p>Checking your history and bookmarks…</p>
        ) : !results.items.length ? (
          <p>
            No close matches yet among your scanned or bookmarked albums with AI
            insights.
          </p>
        ) : (
          <ul className="grid gap-4 md:grid-cols-3">
            {results.items.map((item) => {
              const date = item.savedAt ?? item.scannedAt!;
              const Icon = item.savedAt ? Bookmark : History;
              return (
                <li key={item.albumId} className="min-w-0">
                  <Link
                    href={"/albums/" + item.albumId}
                    className="group flex h-full flex-col rounded-2xl border bg-card p-5 wrap-anywhere hover:border-foreground"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-lg font-bold group-hover:underline">
                        {item.title}
                      </h3>
                      <ArrowUpRight
                        aria-hidden
                        className="shrink-0"
                        size={20}
                      />
                    </div>
                    <p>{item.artist}</p>
                    <p className="my-4 text-sm leading-relaxed">
                      {item.explanation}
                    </p>
                    <div className="mt-auto flex items-center gap-2 text-sm text-muted-foreground">
                      <Icon aria-hidden size={16} />
                      {item.savedAt ? "Saved" : "Scanned"}
                      <time dateTime={date}>
                        {new Date(date).toLocaleDateString()}
                      </time>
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
