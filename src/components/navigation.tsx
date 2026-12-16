"use client";

import { Bookmark, Compass, Disc3, History, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { SettingsLink } from "./settings-link";
import { cn } from "@/lib/utils";

const items = [
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/history", label: "History", icon: History },
  { href: "/bookmarks", label: "Bookmarks", icon: Bookmark },
  { href: "/profile", label: "Profile", icon: UserRound },
];

export function Navigation() {
  const path = usePathname();
  const album = path.startsWith("/albums/");
  return (
    <header className={album ? "md:border-b" : "border-b"}>
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 sm:px-10">
        <Link href="/discover" className={cn(
          "flex items-center gap-1.5 py-4 text-3xl font-black tracking-tighter",
          album && "max-md:hidden",
        )}>
          <Disc3 aria-hidden className="size-8 fill-accent" />deeg
        </Link>
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-background px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:static md:ml-auto md:gap-1 md:border-0 md:p-0">
          {items.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={path === href ? "page" : undefined}
              className={cn(
                "flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-xs font-semibold md:flex-auto md:flex-row md:gap-2 md:rounded-full md:px-3 md:py-3 md:text-sm lg:px-5",
                path === href ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-black/5",
              )}>
              <Icon size={19} aria-hidden />{label}
            </Link>
          ))}
        </nav>
        {path === "/profile" && <SettingsLink className="md:hidden" />}
      </div>
    </header>
  );
}
