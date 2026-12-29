"use client";

import { Button } from "@/components/ui/button";
import Link from "next/link";
import { ArrowUpRight, Library, History } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { jsonBody } from "@/lib/api";
import { relatedQuery } from "@/lib/queries";
import { AlbumThumbnail } from "./album-thumbnail";
import { formatLibraryTime, useLibraryClock } from "./library-time";

export function Related({
  albumId,
  hasInsights,
  connections,
  analytics,
}: {
  albumId: string;
  hasInsights: boolean;
  connections: boolean;
  analytics: boolean;
}) {
  const now = useLibraryClock();
  const {
    data: results,
    isError,
    refetch,
  } = useQuery({
    ...relatedQuery(albumId),
    enabled: hasInsights || connections,
  });

  function renderRelated() {
    if (!hasInsights && !connections) {
      return (
        <p>
          Connections appear when this album and others in your history or
          library have insights.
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
    if (!results) return <p>Checking your history and library…</p>;
    if (!results.items.length) {
      if (connections)
        return <p>No close matches yet among your discovered or saved albums.</p>;
      return (
        <p>
          No close matches yet among your discovered or saved albums with insights.
        </p>
      );
    }

    return (
      <ul className="grid gap-4 md:grid-cols-3">
        {results.items.map((item) => {
          const date = item.savedAt ?? item.scannedAt!;
          const Icon = item.savedAt ? Library : History;
          return (
            <li key={item.albumId} className="flex min-w-0 flex-col">
              <Link
                href={"/albums/" + item.albumId}
                onClick={() => {
                  if (!analytics) return;
                  void fetch("/api/analytics", {
                    method: "POST",
                    ...jsonBody({ event: "Related album opened" }),
                    keepalive: true,
                    mode: "same-origin",
                    redirect: "error",
                    referrerPolicy: "no-referrer",
                  }).catch(() => {});
                }}
                className="group flex flex-1 flex-col rounded-2xl border bg-card p-5 wrap-anywhere hover:border-foreground"
              >
                <div className="flex items-start gap-3">
                  <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl ?? null} />
                  <div className="min-w-0 flex-1">
                    <h3 className="text-lg font-bold group-hover:underline">
                      {item.title}
                    </h3>
                    <p>{item.artist}</p>
                  </div>
                  <ArrowUpRight aria-hidden className="shrink-0" size={20} />
                </div>
                <div className="my-4 space-y-2">
                  {item.connection && (
                    <div className="space-y-1 text-sm">
                      {item.connection.people.map((p) => (
                        <p key={p.artistId}>
                          {p.name}{" "}
                          {p.role === "producer"
                            ? "has production credits"
                            : "performs"}{" "}
                          on both releases.
                        </p>
                      ))}
                      {item.connection.works.map((w) => (
                        <p key={w.workId}>
                          Both include a version of “{w.title}”.
                        </p>
                      ))}
                    </div>
                  )}
                  {item.sharedTags.length > 0 && (
                    <>
                      <p className="text-sm font-semibold">Shared tags</p>
                      <ul
                        aria-label="Shared tags"
                        className="flex flex-wrap gap-x-1.5 gap-y-1"
                      >
                        {item.sharedTags.map(({ category, name }) => (
                          <li
                            key={category}
                            title={category}
                            className="max-w-full rounded-full bg-accent/20 px-2.5 text-xs font-semibold text-foreground"
                          >
                            <span className="sr-only">{category}: </span>
                            <span className="block first-letter:uppercase">
                              {name}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {(item.decade || item.sameCredit) && (
                    <p className="text-sm">
                      {item.decade &&
                        `Both were first released in the ${item.decade}s. `}
                      {item.sameCredit && "The artist credits match."}
                    </p>
                  )}
                </div>
                <div className="mt-auto flex items-center gap-2 text-sm text-muted-foreground">
                  <Icon aria-hidden size={16} />
                  <time dateTime={date}>
                    {item.savedAt ? "Saved" : "Discovered"}{" "}
                    {formatLibraryTime(new Date(date), now, "date")}
                  </time>
                </div>
              </Link>
              {item.connection && (
                <p className="mt-2 text-sm wrap-anywhere text-muted-foreground">
                  MusicBrainz credits ·{" "}
                  <a
                    className="underline"
                    href={
                      "https://musicbrainz.org/release/" +
                      item.connection.currentRelease
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    This album
                  </a>{" "}
                  ·{" "}
                  <a
                    className="underline"
                    href={
                      "https://musicbrainz.org/release/" +
                      item.connection.otherRelease
                    }
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {item.title}
                  </a>
                </p>
              )}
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
