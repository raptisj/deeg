"use client";

import { useSlidingHighlight } from "@/components/ui/sliding-highlight";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, MapPin, Store } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { request } from "@/lib/api";
import { Archive, count } from "../digs/previews";
import {
  albumShops,
  branchLabel,
  shopList,
  type Branch,
} from "@/lib/shops";
import { changeView, useAlbumOrigin } from "../discovery/list-navigation";
import { useShopFilters } from "./filters";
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

function Summary({
  branch,
  onAccent = false,
}: {
  branch: Branch;
  onAccent?: boolean;
}) {
  const secondary = onAccent
    ? "font-medium text-card"
    : "text-muted-foreground";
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
            Last dig · {date(branch.lastScan)}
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
  const { controls, recent, others } = useShopFilters(list.data);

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
        <>
          {controls}
          {[recent, others].map((group, i) =>
            group.length ? (
              <section key={i} className="mt-5">
                <h3 className="mb-3 font-semibold">
                  {i === 0 ? "Recent shops" : recent.length ? "Other shops" : "Shops"}
                  <span className="font-normal text-muted-foreground"> · {group.length}</span>
                </h3>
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
          )}
        </>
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
        <h2 id="discoveries" className="text-xl font-bold">
          Your discoveries here
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Your private discovery history. Availability may have changed.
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
      <Archive key={branch.id + want} shop={branch} want={want} />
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

function DiscoveryTime({ timestamp }: { timestamp: string }) {
  return (
    <time dateTime={timestamp} className="block text-sm text-muted-foreground">
      {new Date(timestamp).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "medium",
      })}
    </time>
  );
}

function Encounter({
  scan,
}: {
  scan: { id: string; scannedAt: string; digScans: number };
}) {
  const remember = useAlbumOrigin("Album");
  const href = "/digs/" + scan.id;
  return (
    <div className="text-sm">
      <DiscoveryTime timestamp={scan.scannedAt} />
      {scan.digScans > 0 && <Link
        href={href}
        onNavigate={() => remember(href)}
        className="inline-flex items-center gap-1 py-2 font-semibold hover:underline"
      >
        View dig · {count(scan.digScans)} <ArrowUpRight size={16} aria-hidden />
      </Link>}
    </div>
  );
}

export function DiscoveredAt({ albumId, libraryItemId, savedAt }: {
  albumId: string;
  libraryItemId: string | null;
  savedAt: string | null;
}) {
  const list = useAlbumShops(albumId);
  if (list.isError)
    return (
      <Button variant="link" onClick={() => list.refetch()}>
        Couldn’t load shop history. Retry
      </Button>
    );
  if (!list.data || (!list.data.length && !libraryItemId)) return null;
  return (
    <section
      id="discovered-at"
      tabIndex={-1}
      className="pt-6 md:mt-8 md:border-t"
    >
      <h2 className="text-xl font-bold">Discovered at</h2>
      {!list.data.length && libraryItemId && (
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="min-w-0 flex-1 wrap-anywhere">
            <span>No shop</span>
            {savedAt && <DiscoveryTime timestamp={savedAt} />}
          </div>
          <EditScanShop id={albumId} libraryItemId={libraryItemId} label="Add shop" />
        </div>
      )}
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
                  {scans.length === 1 ? (
                    <Encounter scan={latest} />
                  ) : (
                    <time
                      dateTime={latest.scannedAt}
                      className="block text-sm text-muted-foreground"
                    >
                      {date(latest.scannedAt)}
                    </time>
                  )}
                </div>
                {scans.length === 1 && (
                  <EditScanShop id={latest.id} shop={shop} label={label} />
                )}
              </div>
              {scans.length > 1 && (
                <details className="mt-1">
                  <summary className="cursor-pointer py-2 text-sm font-semibold">
                    {scans.length} encounters
                  </summary>
                  <ul className="divide-y">
                    {scans.map((scan) => (
                      <li
                        key={scan.id}
                        className="flex items-center justify-between gap-2 py-2"
                      >
                        <Encounter scan={scan} />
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
