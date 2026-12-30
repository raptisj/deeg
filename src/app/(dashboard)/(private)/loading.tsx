"use client";

import { useEffect, useRef } from "react";

function WaveformBar({ height }: { height: number }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const bar = ref.current;
    if (!bar) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animation: Animation;

    function move(element: HTMLSpanElement) {
      const gentle = reduced.matches;
      // Favor taller peaks and shorter troughs over mid-height bars.
      const target = 22 + Math.cos(Math.random() * Math.PI) * (gentle ? 12 : 18);
      const duration = gentle ? 320 + Math.random() * 280 : 120 + Math.random() * 190;

      animation = element.animate(
        [{ height: element.style.height }, { height: `${target}px` }],
        { duration, easing: "ease-in-out" },
      );
      element.style.height = `${target}px`;
      animation.onfinish = () => move(element);
    }

    move(bar);
    return () => {
      animation.onfinish = null;
      animation.cancel();
    };
  }, []);

  return <span ref={ref} className="w-1 rounded-full bg-accent" style={{ height }} />;
}

export default function Loading() {
  return (
    <div role="status" className="grid min-h-[60svh] place-items-center">
      <div aria-hidden="true" className="flex h-10 items-center gap-1">
        {[10, 26, 40, 18, 30, 10].map((height, index) => (
          <WaveformBar key={index} height={height} />
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}
