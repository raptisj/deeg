"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LayoutGrid, List } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import { AlbumBack, BackToTop, useAlbumOrigin } from "../discovery/list-navigation";
import { count, day, More, range, time } from "./previews";
import { useDigs } from "./use-digs";

export function DigDetail({ anchor }: { anchor: string }) {
  const params = useSearchParams();
  const want = params.get("status") === "want";
  const compact = params.get("layout") === "list";
  return <Visit key={anchor + want} anchor={anchor} want={want} compact={compact} />;
}

function Visit({ anchor, want, compact }: { anchor: string; want: boolean; compact: boolean }) {
  const { digs, list } = useDigs({ view: "detail", anchor, ...(want && { status: "want" }) });
  const dig = digs[0];
  const remember = useAlbumOrigin("Dig");
  const unavailable = list.error instanceof ApiError && ["NOT_FOUND", "INVALID_INPUT"].includes(list.error.code);
  function change(filter: boolean, layout: boolean) {
    const url = new URL(location.href);
    if (filter !== want) url.searchParams.delete("page");
    if (filter) url.searchParams.set("status", "want");
    else url.searchParams.delete("status");
    if (layout) url.searchParams.set("layout", "list");
    else url.searchParams.delete("layout");
    window.history.replaceState({ listEntry: history.state?.listEntry }, "", url);
  }
  if (unavailable) return (
    <div><h1>Dig unavailable</h1><Link className="underline" href="/history?view=digs">Return to History</Link></div>
  );
  if (!dig) return list.isPending ? <p role="status">Loading dig…</p> : <More list={list} />;
  const shopUrl = dig.shop?.active ? "/discover/shops/" + dig.shop.slug : null;
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2"><AlbumBack /></div>
      <header className="space-y-2 wrap-anywhere">
        <h1 id="list-title" tabIndex={-1}>
          {shopUrl ? <Link className="hover:underline" href={shopUrl}>{dig.shop?.name} ↗</Link>
            : dig.shop?.name ?? day(dig.start)}
        </h1>
        <p className="text-muted-foreground">
          {dig.shop && day(dig.start) + " · "}{range(dig)}
        </p>
        <p className="font-semibold">{count(dig.scans)} · {count(dig.albums, "album")} · {dig.wanted} Want</p>
      </header>
      <div className="flex items-center justify-between gap-2">
        <div role="group" aria-label="Filter dig" className="flex rounded-full border bg-card p-1">
          {[false, true].map(value => (
            <Button key={String(value)} size="sm" variant={want === value ? "default" : "plain"}
              aria-pressed={want === value} onClick={() => change(value, compact)}>
              {value ? "Want" : "All"}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Layout" className="flex">
          {[LayoutGrid, List].map((Icon, index) => (
            <Button key={index} aria-label={index ? "List" : "Grid"} size="icon"
              variant={compact === !!index ? "default" : "plain"} aria-pressed={compact === !!index}
              onClick={() => change(want, !!index)}>
              <Icon size={18} aria-hidden />
            </Button>
          ))}
        </div>
      </div>
      {!dig.matches && <p>No albums in this dig are on your Want list.</p>}
      <ul className={compact ? "divide-y rounded-2xl border bg-card" : "grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"}>
        {digs.flatMap(page => page.items).map(item => (
          <li key={item.id}>
            <Link href={"/albums/" + item.albumId} onNavigate={() => remember("/albums/" + item.albumId)}
              className={compact ? "group flex items-center gap-3 p-3" : "group block"}>
              <div className={compact ? "shrink-0" : "mb-2 grid aspect-square place-items-center overflow-hidden rounded-xl bg-card [&>img]:size-full [&>svg]:size-1/2"}>
                <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl} />
              </div>
              <div className="min-w-0 flex-1 wrap-anywhere">
                <strong className="block group-hover:underline">{item.title}</strong>
                <span className="text-sm text-muted-foreground">{item.artist}</span>
              </div>
              {compact && <time className="text-xs" dateTime={item.timestamp}>{time(item.timestamp)}</time>}
            </Link>
          </li>
        ))}
      </ul>
      <More list={list} />
      {shopUrl && <Link className="block border-t pt-5 font-semibold hover:underline" href={shopUrl + "#discoveries"}>
        More digs at {dig.shop?.name} →
      </Link>}
      <BackToTop />
    </div>
  );
}
