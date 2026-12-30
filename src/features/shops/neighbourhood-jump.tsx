"use client";

import { MenuSelect } from "@/components/ui/select";

export function NeighbourhoodJump({ names }: { names: string[] }) {
  return <MenuSelect
    aria-label="Jump to a neighbourhood"
    placeholder="Jump to a neighbourhood"
    className="mt-5 rounded-xl font-semibold sm:max-w-sm"
    value=""
    options={names.map((label, index) => ({ label, value: "area-" + index }))}
    onValueChange={id => {
      // Let the menu close before moving focus to the destination.
      requestAnimationFrame(() => {
        const section = document.getElementById(id);
        if (!section) return;
        window.location.hash = id;
        section.focus({ preventScroll: true });
        section.scrollIntoView();
      });
    }}
  />;
}
