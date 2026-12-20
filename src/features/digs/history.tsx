"use client";

import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useSlidingHighlight } from "@/components/ui/sliding-highlight";
import { Library } from "../discovery/library";
import { savePosition } from "../discovery/list-navigation";
import { Archive } from "./previews";

export function HistoryViews() {
  const params = useSearchParams();
  const digs = params.get("view") === "digs";
  const highlight = useSlidingHighlight(digs);
  function switchView() {
    savePosition();
    const url = new URL(location.href);
    const target = digs ? "scanPage" : "digPage";
    const previous = digs ? "digPage" : "scanPage";
    const page = params.get("page");
    if (page) url.searchParams.set(previous, page);
    else url.searchParams.delete(previous);
    url.searchParams.delete("page");
    if (params.get(target)) url.searchParams.set("page", params.get(target)!);
    url.searchParams.delete(target);
    if (digs) url.searchParams.delete("view");
    else url.searchParams.set("view", "digs");
    window.history.pushState(null, "", url);
    window.scrollTo(0, 0);
  }
  return (
    <>
      <div role="group" aria-label="History view" className="mt-5 mb-4 isolate inline-flex gap-1 rounded-full border bg-card p-1">
        {["Scans", "Digs"].map(label => {
          const selected = digs === (label === "Digs");
          return (
            <Button
              key={label}
              size="sm"
              variant="plain"
              aria-pressed={selected}
              className="relative rounded-full font-semibold aria-pressed:text-primary-foreground motion-safe:transition-colors motion-safe:duration-200 px-5 hover:underline"
              onClick={() => { if (!selected) switchView(); }}
            >
              {highlight(selected)}
              {label}
            </Button>
          );
        })}
      </div>
      {digs ? <Archive /> : <Library collection="scans" />}
    </>
  );
}
