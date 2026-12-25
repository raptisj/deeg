"use client";

import { useEffect, useTransition } from "react";
import { Dialog } from "radix-ui";
import { Check, ChevronDown, Ellipsis, Heart, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/components/ui/toast";
import { Button, LoadingButton } from "@/components/ui/button";
import { jsonBody, removeEntry, request } from "@/lib/api";
import { invalidateLibrary } from "@/lib/queries";
import { savedLibraryItem, type LibraryStatus } from "@/lib/discovery";

const choices = {
  want: { label: "Want", icon: Heart, description: "Save for later" },
  have: { label: "Have", icon: Check, description: "I own this album" },
};

export function LibraryButton({
  albumId, libraryItemId, title, status, view, catalogue,
}: {
  catalogue?: { musicbrainzId: string; owner: string };
  albumId: string;
  libraryItemId: string | null;
  title: string;
  status: LibraryStatus | null;
  view?: "all" | LibraryStatus;
}) {
  const inList = view !== undefined;
  const more = view === "have";
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();
  const toast = useToast();
  const client = useQueryClient();

  useEffect(() => {
    if (inList) return;
    const refresh = () => router.refresh();
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [router, inList]);

  function undoMove() {
    change.mutate("want");
  }

  const change = useMutation({
    mutationFn: async (next: LibraryStatus | null) => {
      const path = libraryItemId ? "/api/library/" + libraryItemId : "/api/library";
      const body = jsonBody(libraryItemId
        ? { status: next }
        : { albumId, status: next, musicbrainzId: catalogue?.musicbrainzId });
      const headers = new Headers(body.headers);
      if (catalogue) headers.set("X-Expected-Account", catalogue.owner);
      if (!next) return removeEntry(path, catalogue ? { "X-Expected-Account": catalogue.owner } : undefined);
      const saved = await request(path, savedLibraryItem, {
        method: libraryItemId ? "PATCH" : "POST",
        ...body,
        headers,
      });
      if (saved.albumId !== albumId) throw new Error("Unexpected album");
      return saved.status;
    },
    onError: () => {
      if (!catalogue) toast("Couldn’t update your library.", "error");
    },
    onSuccess: (saved) => {
      if (view === "want" && saved === "have") {
        toast("Moved to Have.", "success", {
          label: "Undo", altText: "Move " + title + " back to Want", onClick: undoMove,
        });
      } else if (!catalogue) {
        toast(saved ? "Saved to " + choices[saved].label + "." : "Removed from Library.");
      }
      if (!inList) startTransition(() => router.refresh());
      // The notification can outlive the row if the album is opened before Undo.
      else if (location.pathname === "/albums/" + albumId) router.refresh();
      return invalidateLibrary(client, "library");
    },
  });
  const pending = change.isPending || refreshing;
  const { label, icon: Icon } = status ? choices[status] : { label: "Add", icon: Plus };

  if (view === "want") {
    return (
      <LoadingButton
        variant="outline"
        size="sm"
        loading={pending}
        aria-label={"I have this · " + title}
        className="min-h-11 shrink-0 px-3 hover:bg-accent/20"
        onClick={() => change.mutate("have")}
      >
        <Check aria-hidden size={16} />
        I have this
      </LoadingButton>
    );
  }

  return (
    <Dialog.Root>
      {/* Keep feedback inside the search dialog. A global toast would intercept Escape. */}
      {catalogue && (
        <span role="status" className={change.isError ? "text-sm text-red-800 dark:text-red-300" : "sr-only"}>
          {change.isError ? "Couldn’t update your library." : change.isSuccess && (
            change.data ? title + " saved to " + choices[change.data].label + "." : title + " removed from Library."
          )}
        </span>
      )}
      <Dialog.Trigger asChild>
        <LoadingButton
          variant={inList && !more ? "outline" : "plain"}
          size={inList && !more ? "sm" : "icon"}
          loading={!catalogue && pending}
          aria-disabled={catalogue && pending}
          onClick={event => { if (pending) event.preventDefault(); }}
          aria-label={more ? "More options for " + title : status ? label + " · Change library status for " + title : catalogue ? "Add to Library · " + title : "Add to Library"}
          className="w-auto justify-self-end rounded-full px-3 font-semibold hover:bg-black/5 disabled:opacity-60"
        >
          {more ? <Ellipsis aria-hidden size={20} /> : (
            <>
              <Icon aria-hidden size={inList ? 17 : 22} />
              <span className={status || catalogue ? "" : "hidden md:inline"}>{label}</span>
              {view === "all" && <ChevronDown aria-hidden size={14} />}
            </>
          )}
        </LoadingButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 motion-safe:animate-[library-fade_180ms_ease-out]" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 grid max-h-[90dvh] gap-3 overflow-auto rounded-t-2xl bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl motion-safe:animate-[library-slide-up_240ms_cubic-bezier(0.22,1,0.36,1)] md:motion-safe:animate-[library-dialog-in_180ms_ease-out] md:inset-auto md:top-1/2 md:left-1/2 md:w-96 md:-translate-1/2 md:rounded-2xl">
          <div>
            <Dialog.Title className="text-xl font-bold">{status ? "Edit Library" : "Add to Library"}</Dialog.Title>
            <Dialog.Description className="wrap-anywhere text-muted-foreground">{title}</Dialog.Description>
          </div>
          {(["want", "have"] as const).map((value) => {
            const { icon: Symbol, label, description } = choices[value];
            return (
              <Dialog.Close key={value} asChild>
                <Button
                  variant="outline"
                  aria-pressed={status === value}
                  className="flex items-center gap-4 rounded-xl text-left hover:bg-accent/20 aria-pressed:bg-accent aria-pressed:text-foreground aria-pressed:hover:bg-accent"
                  onClick={() => { if (status !== value) change.mutate(value); }}
                >
                  <Symbol aria-hidden size={20} />
                  <span>{label}<span className="block text-sm font-normal">{description}</span></span>
                </Button>
              </Dialog.Close>
            );
          })}
          {libraryItemId && (
            <Dialog.Close asChild>
              <Button variant="plain" className="font-semibold text-red-800" onClick={() => change.mutate(null)}>
                Remove from Library
              </Button>
            </Dialog.Close>
          )}
          <Dialog.Close asChild><Button variant="outline">Cancel</Button></Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
