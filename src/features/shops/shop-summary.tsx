import { Store } from "lucide-react";

export function ShopSummary({ name, others = 0, showLabel = false }: {
  name: string;
  others?: number;
  showLabel?: boolean;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
      <Store size={15} aria-hidden className="shrink-0" />
      <span className={showLabel ? "text-left wrap-anywhere" : "truncate"}>
        {showLabel && <span className="font-normal text-muted-foreground">Discovered at </span>}
        {name}
      </span>
      {others > 0 && <span className="shrink-0">+{others} more</span>}
    </span>
  );
}
