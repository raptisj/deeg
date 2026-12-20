"use client";

import { useSlidingHighlight } from "@/components/ui/sliding-highlight";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, MapPin, Store } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { request } from "@/lib/api";
import { batchSize, listPage } from "@/lib/discovery";
import { libraryQuery } from "@/lib/queries";
import {
  albumShops,
  branchLabel,
  groupShops,
  shopList,
  type Branch,
} from "@/lib/shops";
import { AlbumThumbnail } from "../discovery/album-thumbnail";
import {
  BackToTop,
  changeView,
  useAlbumOrigin,
  useListPosition,
} from "../discovery/list-navigation";
import { useActiveShop } from "./active-shop";
import { EditScanShop } from "./picker";
import { ShopSummary } from "./shop-summary";

function date(value: string) {
  return new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" });
}

function Start({ branch }: { branch: Branch }) {
  const { choose } = useActiveShop();
  const router = useRouter();
  return (
    <Button
      className="shrink-0"
      onClick={() => {
        choose(branchLabel(branch));
        router.push("/home");
      }}
    >
      Start digging
    </Button>
  );
}

function Summary({ branch, onAccent = false }: { branch: Branch; onAccent?: boolean }) {
  const secondary = onAccent ? "font-medium text-card text-shadow-sm" : "text-muted-foreground";
  return (
    <>
      <p className={`mt-1 text-sm ${secondary}`}>
        {branch.address} · {branch.neighbourhood}, {branch.city}
      </p>
      {branch.lastScan && (
        <p className="mt-2 text-sm">
          {branch.discoveries}{" "}
          {branch.discoveries === 1 ? "discovery" : "discoveries"} ·{" "}
          {branch.wanted} wanted
          <span className={`block ${secondary}`}>
            Last scan {date(branch.lastScan)}
          </span>
        </p>
      )}
    </>
  );
}

export function ShopDirectory({ slug }: { slug?: string }) {
  const list = useQuery({
    queryKey: ["shops"],
    queryFn: ({ signal }) => request("/api/shops", shopList, { signal }),
  });
  const selected = list.data?.find((branch) => branch.slug === slug);
  const { recent, others } = groupShops(list.data);

  return (
    <div className="space-y-6">
      {slug && (
        <Link
          href="/discover"
          aria-label="Back to Record shops"
          className="grid grid-cols-[1fr_auto_1fr] items-center max-md:-mx-2.5 max-md:-mt-4 max-md:mb-3 md:inline-flex md:gap-2 md:py-2 md:font-semibold md:hover:underline"
        >
          <span className="flex items-center justify-center max-md:size-11 max-md:rounded-full max-md:hover:bg-black/5">
            <ArrowLeft aria-hidden className="md:size-[18px]" />
          </span>
          <span className="max-md:text-xl max-md:font-bold">Record shops</span>
        </Link>
      )}
      {list.isPending ? (
        <p role="status" className="py-5">
          Loading shops…
        </p>
      ) : list.isError ? (
        <Button variant="link" onClick={() => list.refetch()}>
          Couldn’t load shops. Retry
        </Button>
      ) : slug ? (
        selected ? (
          <ShopDetail branch={selected} />
        ) : (
          <h1>Shop unavailable</h1>
        )
      ) : !list.data.length ? (
        <div className="mt-4 rounded-2xl border border-dashed bg-card p-8 text-center">
          <Store
            aria-hidden
            className="mx-auto mb-3 size-10 rounded-full bg-accent p-2"
          />
          <p>No record shops listed yet.</p>
          <Link
            href="/home"
            className="mt-3 inline-block font-semibold underline"
          >
            Scan a cover without a shop
          </Link>
        </div>
      ) : (
        [recent, others].map((group, i) =>
          group.length ? (
            <section key={i} className="mt-5">
              {!!recent.length && (
                <h3 className="mb-3 font-semibold">
                  {i ? "Other shops" : "Recent shops"}
                </h3>
              )}
              <ul className="divide-y rounded-2xl border bg-card">
                {group.map((branch) => (
                  <li
                    key={branch.id}
                    className="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6"
                  >
                    <Link
                      href={"/discover/shops/" + branch.slug}
                      className="group min-w-0 flex-[1_1_16rem] wrap-anywhere"
                    >
                      <span className="text-lg font-bold group-hover:underline">
                        {branch.name}{" "}
                        <ArrowUpRight aria-hidden className="inline size-4" />
                      </span>
                      <Summary branch={branch} />
                    </Link>
                    <Start branch={branch} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )
      )}
    </div>
  );
}

function ShopContacts({ branch }: { branch: Branch }) {
  const { address, city, country, contacts } = branch;
  const params = new URLSearchParams({
    api: "1",
    destination: [address, city, country].join(", "),
  });
  const actions = [
    ["Directions", "https://www.google.com/maps/dir/?" + params],
    ["Website", contacts.website],
    ["Instagram", contacts.instagram],
    ["Facebook", contacts.facebook],
    ["Discogs", contacts.discogs],
    ["Call", contacts.phone && "tel:" + contacts.phone],
    ["Email", contacts.email && "mailto:" + contacts.email],
  ] as const;
  return (
    <div
      aria-label="Shop links"
      role="group"
      className="flex flex-wrap gap-x-5 gap-y-1"
    >
      {actions.map(
        ([label, href]) =>
          href && (
            <a
              key={label}
              href={href}
              target={href.startsWith("https:") ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 py-2 font-semibold hover:underline"
            >
              {label === "Directions" && <MapPin size={16} aria-hidden />}
              {label} <ArrowUpRight size={16} aria-hidden />
            </a>
          ),
      )}
    </div>
  );
}

function ShopDetail({ branch }: { branch: Branch }) {
  const params = useSearchParams();
  const want = params.get("status") === "want";
  const highlight = useSlidingHighlight(want);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-accent p-6 md:p-9">
        <div className="min-w-0 wrap-anywhere">
          <h1 id="list-title" tabIndex={-1}>
            {branch.name}
          </h1>
          <Summary branch={branch} onAccent />
        </div>
        <Start branch={branch} />
      </div>
      <ShopContacts branch={branch} />
      <div>
        <h2 className="text-xl font-bold">Your discoveries here</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your private scan history. Availability may have changed.
        </p>
        <div
          role="group"
          aria-label="Filter discoveries"
          className="mt-4 isolate inline-flex gap-1 rounded-full border bg-card p-1"
        >
          {[false, true].map((value) => (
            <Button
              key={String(value)}
              size="sm"
              aria-pressed={want === value}
              variant="plain"
              className="relative rounded-full font-semibold aria-pressed:text-primary-foreground motion-safe:transition-colors motion-safe:duration-200"
              onClick={() => {
                if (value !== want) changeView("", value ? "want" : undefined);
              }}
            >
              {highlight(want === value)}
              {value ? "Want" : "All"}
            </Button>
          ))}
        </div>
      </div>
      <ShopHistory
        key={branch.id + want}
        branch={branch}
        want={want}
        page={listPage.parse(params.get("page"))}
      />
    </>
  );
}

function ShopHistory({
  branch,
  want,
  page,
}: {
  branch: Branch;
  want: boolean;
  page: number;
}) {
  const [initial] = useState(page);
  const remember = useAlbumOrigin(branch.name);
  const list = useInfiniteQuery(
    libraryQuery(
      "scans",
      "",
      false,
      want ? "want" : undefined,
      initial,
      branch.id,
    ),
  );
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  useListPosition(
    true,
    list.isSuccess,
    Math.max(1, Math.ceil(items.length / batchSize)),
  );
  if (list.isPending) return <p role="status">Loading discoveries…</p>;
  const days = Map.groupBy(items, (item) => date(item.timestamp));
  return (
    <>
      {!items.length && !list.isError && (
        <p className="rounded-2xl border border-dashed p-6 text-center">
          {want
            ? "No albums from this shop are on your Want list."
            : "Your confirmed scans at this shop will appear here."}
        </p>
      )}
      {Array.from(days, ([day, rows]) => (
        <section key={day}>
          <h3 className="mb-2 text-sm font-semibold text-muted-foreground">
            {day}
          </h3>
          <ul className="divide-y rounded-2xl border bg-card">
            {rows.map((item) => (
              <li key={item.id}>
                <Link
                  href={"/albums/" + item.albumId}
                  onNavigate={() => remember("/albums/" + item.albumId)}
                  className="group flex items-center gap-3 p-4 sm:px-6"
                >
                  <AlbumThumbnail key={item.artworkUrl} url={item.artworkUrl} />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <strong className="block group-hover:underline">
                      {item.title}
                    </strong>
                    {item.artist}
                    {item.firstReleaseDate &&
                      " · " + item.firstReleaseDate.slice(0, 4)}
                  </span>
                  <ArrowUpRight aria-hidden size={18} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {list.isError ? (
        <Button
          variant="outline"
          onClick={() =>
            list.isFetchNextPageError ? list.fetchNextPage() : list.refetch()
          }
        >
          Couldn’t load discoveries. Retry
        </Button>
      ) : (
        list.hasNextPage && (
          <Button
            disabled={list.isFetching}
            onClick={() => list.fetchNextPage()}
          >
            Load more
          </Button>
        )
      )}
      <BackToTop />
    </>
  );
}

function useAlbumShops(albumId: string) {
  return useQuery({
    queryKey: ["shops", "album", albumId],
    queryFn: ({ signal }) =>
      request("/api/albums/" + albumId + "/shops", albumShops, { signal }),
  });
}

export function AlbumShopSummary({ albumId }: { albumId: string }) {
  const list = useAlbumShops(albumId);
  const branches = list.data?.flatMap((group) =>
    group.shop ? [group.shop] : [],
  );
  if (list.isError || !branches?.length) return null;
  return (
    <button
      type="button"
      className="-mt-2 mb-5 block max-w-full py-1 hover:underline"
      onClick={() => document.getElementById("discovered-at")?.focus()}
    >
      <ShopSummary
        name={branches[0].name}
        others={branches.length - 1}
        showLabel
      />
    </button>
  );
}

export function DiscoveredAt({ albumId }: { albumId: string }) {
  const list = useAlbumShops(albumId);
  if (list.isError)
    return (
      <Button variant="link" onClick={() => list.refetch()}>
        Couldn’t load shop history. Retry
      </Button>
    );
  if (!list.data?.length) return null;
  return (
    <section
      id="discovered-at"
      tabIndex={-1}
      className="pt-6 md:mt-8 md:border-t"
    >
      <h2 className="text-xl font-bold">Discovered at</h2>
      <ul className="divide-y">
        {list.data.map(({ shop, scans }) => {
          const latest = scans[0];
          const label = shop ? "Edit shop" : "Add shop";
          const name = shop
            ? shop.name + " · " + shop.neighbourhood
            : "No shop";
          return (
            <li key={shop?.id ?? "unassigned"} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 wrap-anywhere">
                  {shop?.active ? (
                    <Link
                      className="font-semibold underline"
                      href={"/discover/shops/" + shop.slug}
                    >
                      {name}
                    </Link>
                  ) : (
                    <span>{name}</span>
                  )}
                  <time
                    dateTime={latest.scannedAt}
                    className="block text-sm text-muted-foreground"
                  >
                    {date(latest.scannedAt)}
                  </time>
                </div>
                {scans.length === 1 && (
                  <EditScanShop id={latest.id} shop={shop} label={label} />
                )}
              </div>
              {scans.length > 1 && (
                <details className="mt-1">
                  <summary className="cursor-pointer py-2 text-sm font-semibold">
                    {label} · {scans.length} scans
                  </summary>
                  <ul className="divide-y">
                    {scans.map((scan) => (
                      <li
                        key={scan.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <time dateTime={scan.scannedAt} className="text-sm">
                          {new Date(scan.scannedAt).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "medium",
                          })}
                        </time>
                        <EditScanShop id={scan.id} shop={shop} label={label} />
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
