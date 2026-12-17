"use client";

import { useToast } from "@/components/ui/toast";
import { LoadingButton } from "@/components/ui/button";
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
  const toast = useToast();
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
    onError: () => toast("Couldn’t update bookmark.", "error"),
    onSuccess: () => {
      toast(bookmarkId ? "Bookmark removed." : "Album bookmarked.");
      startTransition(() => router.refresh());
      return invalidateLibrary(client, "bookmarks");
    },
  });
  const pending = bookmark.isPending || refreshing;

  return (
    <>
      <LoadingButton
        variant="plain"
        size="icon"
        onClick={() => bookmark.mutate()}
        loading={pending}
        aria-label={bookmarkId ? "Remove bookmark" : "Bookmark album"}
        className="justify-self-end rounded-full font-semibold hover:bg-black/5 disabled:opacity-60 md:w-auto md:px-3"
      >
        <Bookmark
          aria-hidden
          size={24}
          fill={bookmarkId ? "currentColor" : "none"}
        />
        <span className="hidden md:inline">{bookmarkId ? "Remove bookmark" : "Bookmark"}</span>
      </LoadingButton>
      <span aria-live="polite" className="sr-only">{pending ? "Updating…" : ""}</span>
      {bookmark.isError && (
        <p className="col-span-full text-sm" role="alert">
          Couldn’t update your bookmark. Refresh and try again.
        </p>
      )}
    </>
  );
}
