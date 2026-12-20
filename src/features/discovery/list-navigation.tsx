"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ArrowLeft, ArrowUp } from "lucide-react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import type { LibraryStatus } from "@/lib/discovery";

type Origin = { album: string; href: string; label: string };
const OriginContext = createContext<{
  origin: Origin | null;
  remember: (origin: Origin) => void;
} | null>(null);

// The dashboard stays mounted between the list and the album. Direct visits
// and new tabs have no originating list and keep the Home link.
export function ListNavigation({ children }: { children: ReactNode }) {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [digOrigin, setDigOrigin] = useState<Origin | null>(null);
  function remember(next: Origin) {
    if (next.album.startsWith("/digs/")) setDigOrigin(next);
    else setOrigin(next);
  }
  const path = usePathname();
  const [previous, setPrevious] = useState(path);
  if (previous !== path) {
    setPrevious(path);
    if (path !== origin?.album) setOrigin(null);
    if (path !== digOrigin?.album && path !== origin?.album) setDigOrigin(null);
  }
  return <OriginContext.Provider value={{ origin: path === digOrigin?.album ? digOrigin : origin, remember }}>{children}</OriginContext.Provider>;
}

export function useAlbumOrigin(shopName?: string) {
  const navigation = useContext(OriginContext);
  return (album: string) => {
    savePosition();
    navigation?.remember({
      album, href: location.pathname + location.search,
      label: shopName ?? (location.pathname === "/history" ? "History" : "Library"),
    });
  };
}

export function AlbumBack() {
  const pathname = usePathname();
  const router = useRouter();
  const navigation = useContext(OriginContext);
  const origin = navigation?.origin?.album === pathname ? navigation.origin : null;
  const dig = pathname.startsWith("/digs/");
  const label = origin?.label ?? (dig ? "History" : "Home");
  return (
    <>
      <Link
        href={origin?.href ?? (dig ? "/history?view=digs" : "/home")}
        onNavigate={origin ? (event) => { event.preventDefault(); router.back(); } : undefined}
        aria-label={"Back to " + label}
        className="flex size-11 items-center justify-center rounded-full hover:bg-black/5"
      >
        <ArrowLeft aria-hidden />
      </Link>
      <span className="max-w-[48vw] truncate text-xl font-bold md:invisible">{label}</span>
    </>
  );
}

export function savePosition() {
  window.history.replaceState({ ...window.history.state, listY: window.scrollY }, "");
}

export function changeView(query: string, status?: LibraryStatus) {
  savePosition();
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (query) params.set("q", query);
  window.history.pushState(null, "", location.pathname + (params.size ? "?" + params : ""));
  window.scrollTo(0, 0);
}

const position = z.number().finite().nonnegative().catch(0);

const reloadKey = "deeg:list-scroll";
const reloadPosition = z.object({ entry: z.uuid(), y: position });

function restorePosition(entry: string) {
  // A reload snapshots the history entry before pagehide. Read the final
  // position once, only for this entry. No searches or records go into storage.
  try {
    const saved = reloadPosition.safeParse(JSON.parse(sessionStorage.getItem(reloadKey) ?? "null")).data;
    sessionStorage.removeItem(reloadKey);
    if (saved?.entry === entry) return saved.y;
  } catch {
    // Storage may be disabled.
  }
  return position.parse(window.history.state?.listY);
}

export function useListPosition(enabled: boolean, ready: boolean, batches: number) {
  const restored = useRef(false);
  useLayoutEffect(() => {
    if (!enabled || !ready) return;
    const entry = z.uuid().safeParse(window.history.state?.listEntry).data ?? crypto.randomUUID();
    if (!restored.current) {
      restored.current = true;
      const y = restorePosition(entry);
      if (!y && location.hash === "#discoveries") document.getElementById("discoveries")?.scrollIntoView();
      else window.scrollTo(0, y);
    }
    const url = new URL(location.href);
    if (batches > 1) url.searchParams.set("page", String(batches));
    else url.searchParams.delete("page");
    const state = { listEntry: entry, listY: window.scrollY };
    if (url.href !== location.href) window.history.replaceState(state, "", url);
    else window.history.replaceState({ ...window.history.state, ...state }, "");

    function onHide() {
      try {
        sessionStorage.setItem(reloadKey, JSON.stringify({ entry, y: window.scrollY }));
      } catch {
        savePosition();
      }
    }
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [enabled, ready, batches]);
}

export function BackToTop() {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const update = () => setVisible(window.scrollY > window.innerHeight);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return visible && (
    <Button
      size="icon"
      aria-label="Back to top"
      className="fixed right-5 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-10 shadow-md md:bottom-6"
      onClick={() => {
        window.scrollTo(0, 0);
        document.getElementById("list-title")?.focus({ preventScroll: true });
      }}
    >
      <ArrowUp aria-hidden size={20} />
    </Button>
  );
}
