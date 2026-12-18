"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowUpRight, Bookmark, History } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { relatedQuery } from "@/lib/queries";
import { formatLibraryTime, useLibraryClock } from "./library-time";

export function Related({
  albumId,
  hasInsights,
}: {
  albumId: string;
  hasInsights: boolean;
}) {
  const now = useLibraryClock();
  const {
    data: results,
    isError,
    refetch,
  } = useQuery({ ...relatedQuery(albumId), enabled: hasInsights });

  function renderRelated() {
    if (!hasInsights) {
      return (
        <p>
          Connections appear when this album and others in your history or
          bookmarks have insights.
        </p>
      );
    }
    if (isError) {
      return (
        <p>
          Couldn’t load related albums.{" "}
          <Button
            variant="link"
            size="auto"
            className="font-semibold"
            onClick={() => refetch()}
          >
            Retry
          </Button>
        </p>
      );
    }
    if (!results) return <p>Checking your history and bookmarks…</p>;
    if (!results.items.length) {
      return (
        <p>
          No close matches yet among your scanned or bookmarked albums with
          insights.
        </p>
      );
    }

    return (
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
                  <ArrowUpRight aria-hidden className="shrink-0" size={20} />
                </div>
                <p>{item.artist}</p>
                <div className="my-4 space-y-2">
                  <p className="text-sm font-semibold">Shared tags</p>
                  <ul aria-label="Shared tags" className="flex flex-wrap gap-x-1.5 gap-y-1">
                    {item.sharedTags.map(({ category, name }) => (
                      <li
                        key={category}
                        title={category}
                        className="max-w-full rounded-full bg-accent/20 px-2.5 text-xs font-semibold text-foreground"
                      >
                        <span className="sr-only">{category}: </span>
                        <span className="block first-letter:uppercase">{name}</span>
                      </li>
                    ))}
                  </ul>
                  {(item.decade || item.sameCredit) && (
                    <p className="text-sm">
                      {item.decade && `Both were first released in the ${item.decade}s. `}
                      {item.sameCredit && "The artist credits match."}
                    </p>
                  )}
                </div>
                <div className="mt-auto flex items-center gap-2 text-sm text-muted-foreground">
                  <Icon aria-hidden size={16} />
                  <time dateTime={date}>
                    {item.savedAt ? "Saved" : "Scanned"}{" "}
                    {formatLibraryTime(new Date(date), now, "date")}
                  </time>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <section className="mt-9" aria-labelledby="related-heading">
      <h2 id="related-heading" className="text-xl font-bold">
        Related discoveries
      </h2>
      <div className="mt-3" aria-live="polite">
        {renderRelated()}
      </div>
    </section>
  );
}
