"use client";

import { Bookmark, Compass, History } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const items = [
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/history", label: "History", icon: History },
  { href: "/bookmarks", label: "Bookmarks", icon: Bookmark },
];

export function Navigation() {
  const path = usePathname();
  return (
    <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t bg-background pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:static md:gap-1 md:border-0 md:p-0">
      {items.map(({ href, label, icon: Icon }) => (
        <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
          className={cn(
            "flex min-w-24 flex-col items-center gap-1 rounded-xl py-2 text-xs font-semibold md:flex-row md:gap-2 md:rounded-full md:px-5 md:py-3 md:text-sm",
            path === href ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-black/5",
          )}>
          <Icon size={19} aria-hidden />{label}
        </Link>
      ))}
    </nav>
  );
}
