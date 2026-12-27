"use client";

import { Dialog } from "radix-ui";
import { Check, ChevronDown, Store } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { jsonBody, request } from "@/lib/api";
import { invalidateLibrary } from "@/lib/queries";
import { branchLabel, editShop, shopList, type Shop } from "@/lib/shops";
import { useShopFilters } from "./filters";
import { useActiveShop } from "./active-shop";

type PickerProps = {
  label: string;
  current?: Shop | null;
  mode: "session" | "history" | "cover" | "library";
  disabled?: boolean;
  onSelect: (shop: Shop | null) => void;
};

function Choices({ current, onSelect, mode }: PickerProps) {
  const list = useQuery({
    queryKey: ["shops"],
    gcTime: 2 * 60 * 60 * 1000, // Keep previously loaded choices available during a shop visit.
    queryFn: ({ signal }) => request("/api/shops", shopList, { signal }),
  });
  const { controls, recent, others } = useShopFilters(list.data);
  const groups = [
    { title: "Recent shops", items: recent },
    { title: recent.length ? "Other shops" : "Record shops", items: others },
  ];
  return (
    <>
      {list.isLoading && <p role="status">Loading shops…</p>}
      {list.isError && (
        <Button variant="link" onClick={() => list.refetch()}>
          Couldn’t load shops. Retry
        </Button>
      )}
      {!list.data?.length && list.isSuccess && (
        <p>No shops listed yet. You can scan without a shop.</p>
      )}
      {controls}
      {groups.map(({ title, items }) =>
        items.length ? (
          <section key={title}>
            <h3 className="mb-1 text-sm font-semibold text-muted-foreground">
              {title} · {items.length}
            </h3>
            {items.map(({ lastScan, ...shop }) => (
              <Dialog.Close key={shop.id} asChild>
                <Button
                  size="auto"
                  variant="plain"
                  className="flex w-full items-center gap-3 rounded-xl px-2 py-3 text-left hover:bg-muted"
                  onClick={() => onSelect(branchLabel(shop))}
                >
                  <Store size={18} aria-hidden />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    <strong className="block">{shop.name}</strong>
                    <span className="block text-sm text-muted-foreground">
                      {shop.address} · {shop.neighbourhood}, {shop.city}
                    </span>
                    {lastScan && (
                      <span className="text-sm">
                        Last dig · {new Date(lastScan).toLocaleDateString(undefined, { dateStyle: "medium" })}
                      </span>
                    )}
                  </span>
                  {current?.id === shop.id && (
                    <Check aria-label="Selected" size={18} />
                  )}
                </Button>
              </Dialog.Close>
            ))}
          </section>
        ) : null,
      )}
      {current && mode !== "session" && (
        <Dialog.Close asChild>
          <Button variant="link" onClick={() => onSelect(null)}>
            {mode === "history" ? "Remove shop" : "Use no shop"}
          </Button>
        </Dialog.Close>
      )}
    </>
  );
}

export function ShopPicker(props: PickerProps) {
  const session = props.mode === "session";
  return (
    <Dialog.Root>
      <Dialog.Trigger asChild>
        <Button
          type="button"
          disabled={props.disabled}
          size="sm"
          variant={session ? "plain" : "outline"}
          className={
            session
              ? "inline-flex min-h-8 min-w-0 items-center gap-2 border-b border-current/50 px-1 py-0 text-left font-semibold hover:border-current"
              : "inline-flex min-w-0 items-center gap-2 text-left hover:bg-white/40"
          }
        >
          {session && <Store size={16} className="shrink-0" aria-hidden />}
          {session && props.current ? (
            <span className="min-w-0 py-1 md:py-0">
              <span className="max-md:block max-md:text-xs max-md:font-normal">Digging at</span>{" "}
              <span className="max-md:block max-md:truncate md:wrap-anywhere">
                {props.current.name}
              </span>
            </span>
          ) : (
            <span className="wrap-anywhere">{props.label}</span>
          )}
          {session && <ChevronDown size={16} className="shrink-0" aria-hidden />}
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
          }}
          tabIndex={-1}
          className="fixed inset-x-0 bottom-0 z-50 grid max-h-[90dvh] grid-rows-[auto_minmax(0,1fr)_auto] gap-4 overflow-hidden rounded-t-2xl bg-card p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-xl motion-safe:animate-[library-slide-up_240ms_ease-out] md:inset-auto md:top-1/2 md:left-1/2 md:w-md md:-translate-1/2 md:rounded-2xl md:motion-safe:animate-[library-dialog-in_180ms_ease-out]">
          <div>
            <Dialog.Title className="text-xl font-bold">
              {session ? "Where are you digging?" : props.label}
            </Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              {session
                ? "New scans will include this shop privately until you clear your selection, switch shops or take a two-hour break."
                : props.mode === "library"
                  ? "This adds the album to History on its original save date. Your active shop stays the same."
                  : "This changes only this entry. Your active shop stays the same."}
            </Dialog.Description>
          </div>
          <div className="-mx-1 grid content-start gap-4 overflow-y-auto overscroll-contain px-1 py-1">
            <Choices {...props} />
          </div>
          <Dialog.Close asChild>
            <Button variant="outline">Cancel</Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ShopControl() {
  const { shop, choose } = useActiveShop();
  return (
    <div className="flex items-center justify-center gap-3 pb-2 md:justify-start">
      <ShopPicker
        mode="session"
        label="Choose shop"
        current={shop}
        onSelect={choose}
      />
      {shop && (
        <Button
          variant="link"
          size="auto"
          className="shrink-0 py-1"
          onClick={() => choose(null)}
        >
          Clear
        </Button>
      )}
    </div>
  );
}

export function EditScanShop({ id, shop, label = "Edit shop", libraryItemId }: {
  id: string;
  shop?: Shop | null;
  label?: string;
  libraryItemId?: string;
}) {
  const client = useQueryClient();
  const toast = useToast();
  const edit = useMutation({
    mutationFn: (next: Shop | null) =>
      request(libraryItemId ? "/api/albums/" + id + "/shops" : "/api/scans/" + id, editShop, {
        method: libraryItemId ? "POST" : "PATCH",
        ...jsonBody({ libraryItemId, shopId: next?.id ?? null }),
      }),
    onSuccess: () => {
      toast("Shop updated.");
      return invalidateLibrary(client, "scans");
    },
    onError: () => {
      toast("Couldn’t update this entry. Choose a shop again.", "error");
      if (libraryItemId) void client.invalidateQueries({ queryKey: ["shops", "album", id] });
    },
  });
  return (
    <ShopPicker
      mode={libraryItemId ? "library" : "history"}
      label={label}
      current={shop}
      disabled={edit.isPending}
      onSelect={edit.mutate}
    />
  );
}
