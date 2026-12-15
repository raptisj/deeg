"use client";

import { Bookmark } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { savedBookmark } from "@/lib/discovery";

export function BookmarkButton({ albumId, bookmarkId }: { albumId: string; bookmarkId: string | null }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState(false);

  useEffect(() => {
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router]);

  function toggle() {
    setError(false);
    startTransition(async () => {
      try {
        if (bookmarkId) {
          const result = await fetch("/api/bookmarks/" + bookmarkId, { method: "DELETE" });
          if (result.status !== 204 && result.status !== 404) throw new Error();
        } else {
          const result = await fetch("/api/bookmarks", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ albumId }),
          });
          if (!result.ok || savedBookmark.parse(await result.json()).albumId !== albumId) throw new Error();
        }
        startTransition(() => router.refresh());
      } catch {
        setError(true);
      }
    });
  }

  return (
    <div>
      <button onClick={toggle} disabled={pending}
        className="inline-flex items-center gap-2 rounded-full bg-primary px-5 py-3 font-semibold text-primary-foreground disabled:opacity-60">
        <Bookmark aria-hidden size={18} fill={bookmarkId ? "currentColor" : "none"} />
        {pending ? "Updating…" : bookmarkId ? "Remove bookmark" : "Bookmark album"}
      </button>
      {error && <p role="alert">Couldn’t update your bookmark. Refresh and try again.</p>}
    </div>
  );
}
