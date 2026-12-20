"use client";

import { useLayoutEffect, useRef } from "react";

// Keep each highlight sized by its button, even when fonts or the viewport change.
export function useSlidingHighlight(selection: string | boolean | undefined) {
  const active = useRef<HTMLSpanElement>(null);
  const previous = useRef<HTMLSpanElement | null>(null);

  useLayoutEffect(() => {
    const from = previous.current;
    const to = active.current;
    previous.current = to;
    if (
      !from ||
      !to ||
      from === to ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    // Sample an interrupted slide before cancelling it so quick taps stay continuous.
    const start = from.getBoundingClientRect();
    from.getAnimations().forEach((animation) => animation.cancel());
    const end = to.getBoundingClientRect();
    // Profile sits in a separate row on mobile.
    if (!start.width || !end.width || Math.abs(start.y - end.y) > 4) return;

    to.animate(
      [
        {
          transform: `translateX(${start.x - end.x}px) scaleX(${start.width / end.width})`,
        },
        { transform: "none" },
      ],
      { duration: 260, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
  }, [selection]);

  function highlight(selected: boolean) {
    return (
      <span
        aria-hidden
        ref={selected ? active : null}
        className="pointer-events-none absolute inset-0 -z-10 origin-left rounded-[inherit] bg-primary"
        style={{ opacity: selected ? 1 : 0 }}
      />
    );
  }

  return highlight;
}
