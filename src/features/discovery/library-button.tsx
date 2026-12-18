"use client";

import { useEffect, useTransition } from "react";
import { Dialog } from "radix-ui";
import { Check, Heart, Plus } from "lucide-react";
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
  albumId, libraryItemId, title, status, inList = false,
}: {
  albumId: string;
  libraryItemId: string | null;
  title: string;
  status: LibraryStatus | null;
  inList?: boolean;
}) {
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

  const change = useMutation({
    mutationFn: async (next: LibraryStatus | null) => {
      const path = libraryItemId ? "/api/library/" + libraryItemId : "/api/library";
      if (!next) return removeEntry(path);
      const saved = await request(path, savedLibraryItem, {
        method: libraryItemId ? "PATCH" : "POST",
        ...jsonBody(libraryItemId ? { status: next } : { albumId, status: next }),
      });
      if (saved.albumId !== albumId) throw new Error("Unexpected album");
      return saved.status;
    },
    onError: () => toast("Couldn’t update your library.", "error"),
    onSuccess: (saved) => {
      toast(saved ? "Saved to " + choices[saved].label + "." : "Removed from Library.");
      if (!inList) startTransition(() => router.refresh());
      return invalidateLibrary(client, "library");
    },
  });
  const pending = change.isPending || refreshing;
  const { label, icon: Icon } = status ? choices[status] : { label: "Add", icon: Plus };

  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <LoadingButton
          variant={inList ? "outline" : "plain"}
          size={inList ? "sm" : "icon"}
          loading={pending}
          aria-label={status ? label + " · Change library status for " + title : "Add to Library"}
          className="w-auto justify-self-end rounded-full px-3 font-semibold hover:bg-black/5 disabled:opacity-60"
        >
          <Icon aria-hidden size={inList ? 17 : 22} />
          <span className={status ? "" : "hidden md:inline"}>{label}</span>
        </LoadingButton>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content className="fixed inset-x-0 bottom-0 z-50 grid max-h-[90dvh] gap-3 overflow-auto rounded-t-2xl bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl md:inset-auto md:top-1/2 md:left-1/2 md:w-96 md:-translate-1/2 md:rounded-2xl">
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
                  className="flex items-center gap-4 rounded-xl text-left hover:bg-accent/20 aria-pressed:bg-primary aria-pressed:text-primary-foreground"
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
