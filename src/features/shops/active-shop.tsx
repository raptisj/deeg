"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Shop } from "@/lib/shops";
import { duration, parseSelection, storageKey, storeSelection, type Selection } from "./session";

const Context = createContext<{
  shop: Shop | null;
  choose: (shop: Shop | null) => void;
  beginCover: () => Shop | null;
} | null>(null);

export function useActiveShop() {
  const value = useContext(Context);
  if (!value) throw new Error("Missing shop provider");
  return value;
}

export function ActiveShop({ owner, children }: { owner: string; children: ReactNode }) {
  const [selection, setSelection] = useState<Selection | null>(null);

  useEffect(() => {
    function refresh() {
      try {
        const raw = localStorage.getItem(storageKey);
        const next = parseSelection(raw, owner, Date.now());
        if (raw && !next) storeSelection(null);
        setSelection(next);
      } catch {
        // Storage is unavailable.
      }
    }
    function sync(event: StorageEvent) {
      if (!event.key || event.key === storageKey) refresh();
    }
    refresh();
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [owner]);

  useEffect(() => {
    if (!selection) return;
    const timer = setTimeout(() => {
      setSelection(null);
      storeSelection(null);
    }, Math.max(0, selection.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [selection]);

  function choose(shop: Shop | null) {
    const next = shop && { owner, shop, expires: Date.now() + duration };
    storeSelection(next);
    setSelection(next);
  }

  function beginCover() {
    const shop = selection && selection.expires > Date.now() ? selection.shop : null;
    choose(shop);
    return shop;
  }

  return <Context.Provider value={{ shop: selection?.shop ?? null, choose, beginCover }}>
    {children}
  </Context.Provider>;
}
