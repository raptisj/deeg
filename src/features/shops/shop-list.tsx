"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { ShopQuery } from "./shop-search";

const batchSize = 25;

type Props<T> = ShopQuery & {
  city: string;
  controls: ReactNode;
  recent?: T[];
  shops: T[];
  renderShop: (shop: T) => ReactNode;
};

export function ShopList<T>({ controls, recent, shops, renderShop, city, search, selectedSlug }: Props<T>) {
  const list = useRef<HTMLDivElement>(null);
  const filter = JSON.stringify([city, search, selectedSlug]);
  const previous = useRef(filter);

  // A filter change deep in the list should reveal the first match under the sticky row.
  useLayoutEffect(() => {
    if (previous.current !== filter && list.current && list.current.getBoundingClientRect().top < 0) {
      list.current.scrollIntoView({ block: "start" });
    }
    previous.current = filter;
  }, [filter]);

  return (
    <div ref={list} className="space-y-5">
      <div className="sticky top-0 z-10 bg-background py-2">{controls}</div>
      {!!recent?.length && (
        <ShopRows title="Recent shops" shops={recent} renderShop={renderShop} />
      )}
      {shops.length > 0 && (
        <ShopRows key={filter} shops={shops} renderShop={renderShop}
          title={recent && (recent.length ? "Other shops" : "Shops")} />
      )}
    </div>
  );
}

function ShopRows<T>({ title, shops, renderShop }: Pick<Props<T>, "shops" | "renderShop"> & { title?: string }) {
  const [limit, setLimit] = useState(batchSize);
  return (
    <section>
      {title && (
        <h3 className="mb-3 font-semibold">
          {title}
          <span className="font-normal text-muted-foreground"> · {shops.length}</span>
        </h3>
      )}
      <ul className="divide-y rounded-2xl border bg-card [&>li]:scroll-mt-32">
        {shops.slice(0, limit).map(renderShop)}
      </ul>
      {limit < shops.length && (
        <div className="mt-4 flex flex-col items-center gap-2">
          <p role="status" className="text-sm text-muted-foreground">{limit} of {shops.length} shops</p>
          <Button variant="outline" onClick={() => setLimit(n => n + batchSize)}>Show more</Button>
        </div>
      )}
    </section>
  );
}
