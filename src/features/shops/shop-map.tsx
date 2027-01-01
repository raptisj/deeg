"use client";

import type { ShopQuery } from "./shop-search";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, LocateFixed, MapPin, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { directions, shopPoints } from "@/lib/shop-map";
import type { Branch, PublicBranch } from "@/lib/shops";
import type { mountMap } from "./shop-map-layers";
import { useShopView } from "./shop-view-switch";

type MapBranch = PublicBranch &
  Partial<Pick<Branch, "lastScan" | "discoveries" | "wanted">>;
type Props = ShopQuery & { branches: MapBranch[]; city: string };
const emptySelection: number[] = [];
type Controller = ReturnType<typeof mountMap>;

export function ShopMap({ controls, ...props }: Props & { controls: React.ReactNode }) {
  const { styleUrl } = useShopView();
  const [attempt, retry] = useState(0);
  const total = props.branches.length;
  if (!styleUrl) return controls;
  const points = shopPoints(props.branches);
  const mapped = points.features.length;
  return (
    <section aria-label="Record shop map" className="shop-map relative space-y-3">
      <div data-map-filters className="-inset-x-2 top-3 z-20 sm:-inset-x-7 md:inset-x-3">
        {controls}
      </div>
      {total > 0 && !mapped && (
        <p role="status" className="text-sm">No verified locations for these shops.</p>
      )}
      {!!mapped && (
        <>
          <MapCanvas
            key={attempt}
            {...props}
            styleUrl={styleUrl}
            points={points}
            retry={() => retry((n) => n + 1)}
          />
          <div className="flex flex-wrap justify-between gap-x-5 gap-y-2 text-xs text-muted-foreground">
            <p>
              Map tiles share your IP and viewed area with{" "}
              {new URL(styleUrl).hostname}. No GPS access.
            </p>
            <p className="space-x-2">
              <a
                className="underline"
                href="https://openfreemap.org/"
                target="_blank"
                rel="noreferrer"
              >
                OpenFreeMap
              </a>
              <a
                className="underline"
                href="https://openmaptiles.org/"
                target="_blank"
                rel="noreferrer"
              >
                OpenMapTiles
              </a>
              <a
                className="underline"
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noreferrer"
              >
                © OpenStreetMap contributors
              </a>
              <a
                className="underline"
                href="https://docs.overturemaps.org/attribution/"
                target="_blank"
                rel="noreferrer"
              >
                Overture Maps Foundation
              </a>
            </p>
            <p>
              Places via Overture · Meta (
              <a
                className="underline"
                href="https://cdla.dev/permissive-2-0/"
                target="_blank"
                rel="noreferrer"
              >
                CDLA 2.0
              </a>
              ){" · "}
              <a
                className="underline"
                href="https://opensource.foursquare.com/places-notice-txt/"
                target="_blank"
                rel="noreferrer"
              >
                © 2024 Foursquare Labs, Inc.
              </a>{" "}
              (
              <a
                className="underline"
                href="https://www.apache.org/licenses/LICENSE-2.0"
                target="_blank"
                rel="noreferrer"
              >
                Apache 2.0
              </a>
              )
            </p>
          </div>
        </>
      )}
    </section>
  );
}

function MapCanvas({
  branches,
  search,
  city,
  selectedSlug,
  points,
  styleUrl,
  retry,
}: Props & {
  points: ReturnType<typeof shopPoints>;
  styleUrl: string;
  retry: () => void;
}) {
  const { switchTo, remember, restore } = useShopView();
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const controller = useRef<Controller | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const signature = JSON.stringify([
    city,
    search,
    branches.map((b) => [b.slug, b.location]),
  ]);
  const [previous, setPrevious] = useState(signature);
  const [indices, select] = useState<number[]>([]);
  // An overlap chooser can be open while a filter removes some of its branches.
  const selection = previous === signature ? indices : emptySelection;
  const selected = selection.length === 1 ? selection[0] : undefined;
  const branch = selected === undefined ? undefined : branches[selected];
  const target = branches[selection[0]]?.location;
  if (previous !== signature) {
    setPrevious(signature);
    select([]);
  }

  const label = useEffectEvent(
    (index: number) => branches[index]?.name ?? "Shop",
  );
  const initialize = useEffectEvent((map: Controller) => {
    const saved =
      restore?.search === search && restore.city === city
        ? restore.camera
        : undefined;
    map.update(points, saved);
  });
  const update = useEffectEvent(() => controller.current?.update(points));
  useEffect(() => {
    update();
  }, [signature]);

  const failed = state === "failed";
  useEffect(() => {
    if (failed) return;
    let active = true;
    const fail = () => {
      if (active) setState("failed");
    };
    const timeout = window.setTimeout(fail, 20000);
    window.addEventListener("offline", fail);
    if (!navigator.onLine) fail();
    else
      void import("./shop-map-layers")
        .then(({ mountMap }) => {
          if (!active || !host.current) return;
          const map = mountMap({
            container: host.current,
            styleUrl,
            label: (i) => label(i),
            fail,
            ready() {
              clearTimeout(timeout);
              if (active) setState("ready");
            },
            select(indices, button) {
              origin.current = button;
              select(indices);
            },
          });
          controller.current = map;
          initialize(map);
        })
        .catch(fail);
    return () => {
      active = false;
      clearTimeout(timeout);
      window.removeEventListener("offline", fail);
      controller.current?.remove();
      controller.current = null;
    };
  }, [failed, styleUrl]);

  useEffect(() => {
    const map = controller.current;
    map?.highlight(selected, origin.current);
    if (!panel.current || !map) return;
    host.current?.scrollIntoView({ block: "nearest" });
    panel.current.focus({ preventScroll: true });
    if (target) map.reveal([target.longitude, target.latitude], panel.current);
  }, [selection, selected, target]);

  function close() {
    select([]);
    const button = origin.current;
    if (button?.isConnected) button.focus({ preventScroll: true });
    else host.current?.querySelector("canvas")?.focus({ preventScroll: true });
  }

  if (failed)
    return (
      <div role="alert" className="rounded-2xl border bg-card p-6 text-center">
        <p>
          Map unavailable. Check your connection or browser’s WebGL support.
        </p>
        <div className="mt-4 flex justify-center gap-3">
          <Button onClick={retry}>Retry</Button>
          <Button variant="outline" onClick={() => switchTo(false)}>
            Show List
          </Button>
        </div>
      </div>
    );

  return (
    <div
      data-map-canvas
      className="relative isolate h-[clamp(420px,63dvh,740px)] overflow-hidden bg-[#edece7] max-md:-mx-5 sm:max-md:-mx-10 md:rounded-2xl md:border"
      onKeyDown={(e) => {
        if (e.key === "Escape" && selection.length) close();
      }}
    >
      <div ref={host} className="size-full" />
      {state === "loading" ? (
        <p
          role="status"
          className="absolute inset-0 z-10 grid place-items-center bg-background/80"
        >
          Loading map…
        </p>
      ) : (
        <Button
          size="icon"
          variant="outline"
          aria-label="Show all results"
          data-map-reset
          className="absolute top-16 left-3 z-10 bg-card shadow-sm"
          onClick={() => {
            select([]);
            controller.current?.fit();
          }}
        >
          <LocateFixed size={16} aria-hidden />
        </Button>
      )}
      {selection.length > 0 && (
        <div
          ref={panel}
          tabIndex={-1}
          role="dialog"
          aria-label={branch?.name ?? "Shops at this location"}
          className="absolute inset-x-2 bottom-9 z-10 max-h-[48%] overflow-auto rounded-2xl border bg-card p-4 shadow-xl outline-none md:inset-auto md:top-1/2 md:left-4 md:max-h-[68%] md:w-72 md:-translate-y-1/2 md:p-5"
        >
          <Button
            size="icon"
            variant="plain"
            className="absolute top-1 right-1 rounded-full hover:bg-background"
            aria-label="Close shop details"
            onClick={close}
          >
            <X size={18} aria-hidden />
          </Button>
          {branch ? (
            <>
              <h3 className="pr-7 text-lg font-bold wrap-anywhere">
                {branch.name}
              </h3>
              <p className="mt-1 text-sm text-muted-foreground wrap-anywhere">
                {branch.address} · {branch.neighbourhood}, {branch.city}
              </p>
              {branch.lastScan && (
                <p className="mt-3 text-sm">
                  Last dig ·{" "}
                  {new Date(branch.lastScan).toLocaleDateString(undefined, {
                    dateStyle: "medium",
                  })}
                  <br />
                  {branch.discoveries}{" "}
                  {branch.discoveries === 1 ? "discovery" : "discoveries"} ·{" "}
                  {branch.wanted} wanted
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
                <Button size="sm" asChild>
                  <Link
                    prefetch={false}
                    href={"/discover/shops/" + branch.slug}
                    onNavigate={() => {
                      const camera = controller.current?.camera();
                      if (camera)
                        remember({
                          slug: branch.slug,
                          camera,
                          search,
                          city,
                          selectedSlug,
                        });
                    }}
                  >
                    View shop
                  </Link>
                </Button>
                <a
                  className="inline-flex items-center gap-1 font-semibold hover:underline"
                  target="_blank"
                  rel="noopener noreferrer"
                  href={directions(branch)}
                >
                  Directions <ArrowUpRight size={15} aria-hidden />
                </a>
              </div>
            </>
          ) : (
            <>
              <h3 className="pr-7 font-bold">Shops at this location</h3>
              {selection.map((index) => (
                <button
                  key={index}
                  className="flex w-full items-center gap-2 border-b py-3 text-left hover:underline"
                  onClick={() => select([index])}
                >
                  <MapPin size={16} aria-hidden />
                  {branches[index].name} · {branches[index].address}
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}
