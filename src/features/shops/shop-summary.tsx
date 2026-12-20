import { Store } from "lucide-react";

export function ShopSummary({ name, others = 0 }: { name: string; others?: number }) {
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
      <Store size={15} aria-hidden className="shrink-0" />
      <span className="truncate">{name}</span>
      {others > 0 && <span className="shrink-0">+{others} more</span>}
    </span>
  );
}
