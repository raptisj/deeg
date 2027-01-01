"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { digCount, type Dig } from "@/lib/digs";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import { BackToTop, useAlbumOrigin } from "../discovery/list-navigation";
import { useDigs } from "./use-digs";

export function day(value: string) {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

export function time(value: string) {
  return new Date(value).toLocaleTimeString(undefined, { timeStyle: "short" });
}

export function range(dig: Dig) {
  if (dig.scans === 1) return time(dig.start);
  const end = dig.expiresAt ? "Now" : time(dig.end);
  const date = day(dig.start) === day(dig.end) ? "" : day(dig.end) + " ";
  return time(dig.start) + " – " + date + end;
}

export function count(n: number, noun = "scan") {
  return n + " " + noun + (n === 1 ? "" : "s");
}

export function More({ list }: Pick<ReturnType<typeof useDigs>, "list">) {
  if (!list.hasNextPage && !list.isError) return null;
  return (
    <Button variant="outline" disabled={list.isFetching}
      onClick={() => list.isError && !list.isFetchNextPageError ? list.refetch() : list.fetchNextPage()}>
      {list.isError ? "Couldn’t load digs. Retry" : list.isFetching ? "Loading…" : "Load more"}
    </Button>
  );
}

export function Archive({ shop, want }: { shop?: { id: string; name: string }; want?: boolean }) {
  const { list, digs } = useDigs(shop
    ? { view: "shop", shopId: shop.id, ...(want && { status: "want" }) }
    : { view: "archive" });
  const remember = useAlbumOrigin(shop?.name ?? "History");
  if (list.isPending) return <p role="status">Loading digs…</p>;
  const days = Map.groupBy(digs, dig => day(dig.start));
  return (
    <div className="space-y-6">
      {!digs.length && !list.isError && (
        <p className="rounded-2xl border border-dashed p-6 text-center">
          {want ? "No albums from this shop are on your Want list."
            : shop ? "Your confirmed scans at this shop will appear here." : "Your confirmed scans will appear here."}
        </p>
      )}
      {Array.from(days, ([date, visits]) => (
        <section key={date}>
          <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{date}</h3>
          <ul className="divide-y rounded-2xl border bg-card">
            {visits.map(dig => {
              const href = "/digs/" + dig.id + (want ? "?status=want" : "");
              return (
                <li key={dig.id} className="p-4 sm:px-6">
                  <Link href={href} onNavigate={() => remember("/digs/" + dig.id)}
                    className="group flex items-center justify-between gap-3 pb-3">
                    <div className="min-w-0 wrap-anywhere">
                      <strong className="block group-hover:underline">
                        {dig.expiresAt && "Current dig · "}
                        {!shop && dig.shop && dig.shop.name + " · "}{range(dig)}
                      </strong>
                      <span className="text-sm text-muted-foreground">
                        {digCount(dig)}
                        {want ? " · " + dig.matches + " matching Want" : dig.wanted > 0 && " · " + dig.wanted + " Want"}
                      </span>
                    </div>
                    <ArrowUpRight aria-hidden size={18} />
                  </Link>
                  <div className="flex items-start gap-2">
                    {dig.items.map(item => (
                      <Link key={item.id} href={"/albums/" + item.albumId}
                        onNavigate={() => remember("/albums/" + item.albumId)}
                        className="min-w-0 max-w-24 flex-1 hover:underline"
                        aria-label={item.title + " · " + item.artist} title={item.title + " · " + item.artist}>
                        <div className="flex h-12 items-center">
                          <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl} />
                        </div>
                        <span className="mt-1 block truncate text-sm font-medium">{item.title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{item.artist}</span>
                      </Link>
                    ))}
                    {dig.matches > dig.items.length && (
                      <Link href={href} onNavigate={() => remember("/digs/" + dig.id)}
                        className="p-2 text-sm font-semibold hover:underline">+{dig.matches - dig.items.length}</Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <More list={list} />
      <BackToTop />
    </div>
  );
}
