import { Check, Heart } from "lucide-react";
import type { LibraryStatus } from "@/lib/discovery";

export function LibraryBadge({ status, compact = false }: { status: LibraryStatus; compact?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full bg-primary px-2 font-semibold text-primary-foreground ${
      compact ? "mb-1 py-1 text-xs" : "absolute top-2 left-2 py-0.5 text-[11px] leading-4 shadow-sm"
    }`}>
      {status === "have" ? <Check size={compact ? 14 : 12} aria-hidden /> : <Heart size={compact ? 14 : 12} aria-hidden />}
      {status === "have" ? "Have" : "Want"}
    </span>
  );
}
