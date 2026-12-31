"use client";

import type { ShopQuery } from "./shop-search";
import { createContext, useContext, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { List, Map as MapIcon } from "lucide-react";
import type { Camera } from "@/lib/shop-map";
import { Button } from "@/components/ui/button";

type MapReturn = ShopQuery & { slug: string; camera: Camera; city: string };
const views = [{ name: "List", Icon: List, map: false }, { name: "Map", Icon: MapIcon, map: true }];
const Context = createContext<{
  styleUrl: string | null;
  origin: MapReturn | null;
  remember: (origin: MapReturn | null) => void;
}>({ styleUrl: null, origin: null, remember: () => {} });

// The Discover layout survives profile navigation. Never store activity or searches in the URL.
export function ShopMapProvider({ styleUrl, children }: { styleUrl: string | null; children: ReactNode }) {
  const [origin, remember] = useState<MapReturn | null>(null);
  return <Context.Provider value={{ styleUrl, origin, remember }}>{children}</Context.Provider>;
}

export function useShopView(slug?: string) {
  const { styleUrl, origin, remember } = useContext(Context);
  const map = useSearchParams().get("view") === "map" && !!styleUrl;
  function switchTo(showMap: boolean) {
    if (showMap === map) return;
    remember(null);
    const url = new URL(location.href);
    if (showMap) url.searchParams.set("view", "map");
    else url.searchParams.delete("view");
    history.replaceState(null, "", url);
  }
  return { styleUrl, map, switchTo, remember, restore: map ? origin : null,
    back: slug && origin?.slug === slug ? "?view=map" : "" };
}

export function ShopViewSwitch() {
  const { map, switchTo, styleUrl } = useShopView();
  if (!styleUrl) return null;
  return <div role="group" aria-label="Shop view" className="inline-flex gap-1 rounded-full border bg-card p-1">
    {views.map(({ name, Icon, map: showMap }) => <Button key={name} size="sm" variant="plain"
      className="inline-flex items-center gap-1 rounded-full px-2 font-semibold sm:gap-1.5 sm:px-3 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
      aria-pressed={map === showMap} onClick={() => switchTo(showMap)}>
      <Icon aria-hidden size={16} />{name}
    </Button>)}
  </div>;
}
