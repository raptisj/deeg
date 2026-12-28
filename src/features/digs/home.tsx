"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { digCount, homeSections } from "@/lib/digs";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import { formatLibraryTime, useLibraryClock } from "../discovery/library-time";
import { useAlbumOrigin } from "../discovery/list-navigation";
import { day, More, time } from "./previews";
import { LibraryBadge } from "./library-badge";
import { useDigs } from "./use-digs";

const heading = "mt-9 mb-4 flex items-center justify-between gap-3";
const link = "flex items-center gap-1 py-2 text-sm font-medium hover:underline";

export function HomeDigs() {
  const { list, digs } = useDigs({ view: "home" });
  const { current, recent, scans } = homeSections(digs);
  const showBadges = current?.items.some(item => item.status);
  const remember = useAlbumOrigin("Home");
  const now = useLibraryClock();
  return (
    <>
      {current && (
        <section aria-label="Current dig" className="mt-9 rounded-2xl border bg-card p-4 sm:px-6">
          <Link className="group flex items-center justify-between gap-3"
            href={"/digs/" + current.id} onNavigate={() => remember("/digs/" + current.id)}>
            <div className="min-w-0 wrap-anywhere">
              <h2 className="text-xl font-bold group-hover:underline">Current dig</h2>
              <p className="text-sm text-muted-foreground">
                {current.shop && current.shop.name + " · "}Since {time(current.start)}
              </p>
            </div>
            <span className="flex max-w-[55%] items-center gap-1 text-right text-sm font-semibold">
              {digCount(current)} <ArrowUpRight size={16} aria-hidden />
            </span>
          </Link>
          <div className="mt-4 flex gap-3 overflow-x-auto pb-2">
            {current.items.map(item => (
              <Link key={item.id} className="w-34 shrink-0 hover:underline"
                href={"/albums/" + item.albumId} onNavigate={() => remember("/albums/" + item.albumId)}>
                <div className="grid aspect-square w-full place-items-center overflow-hidden rounded-xl bg-background [&>img]:size-full [&>svg]:size-1/2">
                  <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl} />
                </div>
                {showBadges && (
                  <div className="mt-2 flex h-6 items-start">
                    {item.status && <LibraryBadge status={item.status} compact />}
                  </div>
                )}
                <strong className="mt-2 block truncate text-sm">{item.title}</strong>
                <span className="block truncate text-xs">{item.artist}</span>
                <time dateTime={item.timestamp} className="text-xs text-muted-foreground">
                  {item.manualSearch ? "Verified by search" : "Scanned"} {formatLibraryTime(new Date(item.timestamp), now)}
                </time>
              </Link>
            ))}
            {current.scans > current.items.length && (
              <Link className="self-center whitespace-nowrap font-semibold underline" href={"/digs/" + current.id}
                onNavigate={() => remember("/digs/" + current.id)}>View all</Link>
            )}
          </div>
        </section>
      )}
      <div className={heading}>
        {(!current || scans.length > 0) && <h2 className="text-xl font-bold">{scans.some(item => item.manualSearch) ? "Recent discoveries" : "Recent scans"}</h2>}
        <Link href="/history" className={link + " ml-auto"}>View history <ArrowUpRight aria-hidden size={16} /></Link>
      </div>
      {list.isPending && <p role="status">Loading scans…</p>}
      <More list={list} />
      {!digs.length && list.isSuccess && <p>Your confirmed scans will appear here.</p>}
      {!!scans.length && (
        <ul className="divide-y rounded-2xl border bg-card">
          {scans.map(item => (
            <li key={item.id}>
              <Link className="group flex items-center gap-3 p-4 sm:px-6" href={"/albums/" + item.albumId}
                onNavigate={() => remember("/albums/" + item.albumId)}>
                <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl} />
                <div className="min-w-0 flex-1 wrap-anywhere">
                  <h3 className="text-lg font-bold group-hover:underline">{item.title}</h3>
                  <p>{item.artist}{item.firstReleaseDate && " · " + item.firstReleaseDate.slice(0, 4)}</p>
                  <time className="text-sm text-muted-foreground" dateTime={item.timestamp}>
                    {item.manualSearch ? "Verified by search" : "Scanned"} {formatLibraryTime(new Date(item.timestamp), now)}
                  </time>
                  {item.branch && <p className="text-sm font-medium">{item.branch.name} · {item.branch.neighbourhood}</p>}
                </div>
                <ArrowUpRight size={18} aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!!recent.length && (
        <section aria-label="Recent digs">
          <div className={heading}>
            <h2 className="text-xl font-bold">Recent digs</h2>
            <Link href="/history?view=digs" className={link}>All <ArrowUpRight aria-hidden size={16} /></Link>
          </div>
          <ul className="grid gap-3 md:grid-cols-3">
            {recent.map(dig => (
              <li key={dig.id}>
                <Link href={"/digs/" + dig.id} onNavigate={() => remember("/digs/" + dig.id)}
                  className="group flex h-full items-center gap-3 rounded-2xl border bg-card p-4">
                  <div className="grid size-16 shrink-0 grid-cols-2 grid-rows-2 gap-0.5 [&>:only-child]:col-span-2 [&>:only-child]:row-span-2 overflow-hidden rounded-lg bg-primary/5 [&>*]:size-full [&>img]:rounded-none">
                    {dig.items.map(item => <AlbumThumbnail key={item.id} url={item.artworkUrl} />)}
                  </div>
                  <div className="min-w-0 wrap-anywhere">
                    <strong className="group-hover:underline">{dig.shop?.name ?? day(dig.start)}</strong>
                    <p className="text-sm text-muted-foreground">
                      {dig.shop ? day(dig.start) : time(dig.start)} · {digCount(dig)}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
