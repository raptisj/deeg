"use client";

import { Button } from "@/components/ui/button";
import { Bookmark } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { jsonBody, removeEntry, request } from "@/lib/api";
import { invalidateLibrary } from "@/lib/queries";
import { useEffect, useTransition } from "react";
import { savedBookmark } from "@/lib/discovery";

export function BookmarkButton({
  albumId,
  bookmarkId,
}: {
  albumId: string;
  bookmarkId: string | null;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const client = useQueryClient();

  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);

  const bookmark = useMutation({
    mutationFn: async () => {
      if (bookmarkId) return removeEntry("/api/bookmarks/" + bookmarkId);
      const saved = await request("/api/bookmarks", savedBookmark, {
        method: "POST",
        ...jsonBody({ albumId }),
      });
      if (saved.albumId !== albumId) throw new Error("Unexpected album");
    },
    onSuccess: () => {
      startTransition(() => router.refresh());
      return invalidateLibrary(client, "bookmarks");
    },
  });
  const pending = bookmark.isPending || refreshing;

  function bookmarkLabel(addLabel: string) {
    if (pending) return "Updating…";
    if (bookmarkId) return "Remove bookmark";
    return addLabel;
  }

  return (
    <>
      <Button
        variant="plain"
        size="icon"
        onClick={() => bookmark.mutate()}
        disabled={pending}
        aria-label={bookmarkLabel("Bookmark album")}
        className="justify-self-end gap-2 rounded-full font-semibold hover:bg-black/5 disabled:opacity-60 md:w-auto md:px-3"
      >
        <Bookmark
          aria-hidden
          size={24}
          fill={bookmarkId ? "currentColor" : "none"}
        />
        <span className="hidden md:inline">{bookmarkLabel("Bookmark")}</span>
      </Button>
      {bookmark.isError && (
        <p className="col-span-full text-sm" role="alert">
          Couldn’t update your bookmark. Refresh and try again.
        </p>
      )}
    </>
  );
}
