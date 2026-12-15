"use client";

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

  return (
    <div>
      <button
        onClick={() => bookmark.mutate()}
        disabled={pending}
        className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-60"
      >
        <Bookmark
          aria-hidden
          size={18}
          fill={bookmarkId ? "currentColor" : "none"}
        />
        {pending
          ? "Updating…"
          : bookmarkId
            ? "Remove bookmark"
            : "Bookmark album"}
      </button>
      {bookmark.isError && (
        <p role="alert">
          Couldn’t update your bookmark. Refresh and try again.
        </p>
      )}
    </div>
  );
}
