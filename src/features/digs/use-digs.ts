"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { request } from "@/lib/api";
import { digPage, type DigPage } from "@/lib/digs";
import { listPage } from "@/lib/discovery";
import { useListPosition } from "../discovery/list-navigation";

type View = { view: "home" | "archive" }
  | { view: "shop"; shopId: string; status?: "want" }
  | { view: "detail"; anchor: string; status?: "want" };

export function useDigs(view: View) {
  const params = useSearchParams();
  const [initial] = useState(view.view === "home" ? 1 : listPage.parse(params.get("page")));
  const list = useInfiniteQuery({
    queryKey: ["digs", view, initial],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const search = new URLSearchParams(view);
      const pages: DigPage[] = [];
      let cursor = pageParam;
      do {
        if (cursor) search.set("cursor", cursor);
        const page = await request("/api/digs?" + search, digPage, { signal });
        pages.push(page);
        cursor = page.nextCursor;
      } while (!pageParam && cursor && pages.length < initial);
      return pages;
    },
    getNextPageParam: last => last.at(-1)?.nextCursor,
  });
  const pages = list.data?.pages.flat() ?? [];
  const digs = pages.flatMap(page => page.digs);
  const expires = digs[0]?.expiresAt;
  const now = pages[0]?.now;
  const { refetch } = list;
  useEffect(() => {
    if (!expires || !now) return;
    // Use server time so a skewed device clock cannot keep a visit open.
    const timer = window.setTimeout(() => void refetch(), Math.max(100, Date.parse(expires) - Date.parse(now)));
    return () => clearTimeout(timer);
  }, [expires, now, refetch]);
  useListPosition(true, list.isSuccess, pages.length);
  return { list, digs };
}
