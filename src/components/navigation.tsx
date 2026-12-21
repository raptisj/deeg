"use client";

import { InstallButton } from "@/components/install-button";
import { useSlidingHighlight } from "@/components/ui/sliding-highlight";
import { Library, Compass, Disc3, House, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const items = [
  { href: "/home", label: "Home", icon: House },
  { href: "/library", label: "Library", icon: Library },
  { href: "/discover", label: "Discover", icon: Compass },
];

export function Navigation() {
  const current = usePathname();
  const hideMobileHeader =
    current.startsWith("/albums/") || current.startsWith("/discover/shops/");
  const path = current.startsWith("/discover/") ? "/discover" : current;
  const highlight = useSlidingHighlight(path);
  return (
    <header className={cn("border-b", hideMobileHeader && "max-md:border-b-0")}>
      <div className="md:isolate mx-auto flex max-w-6xl items-center justify-between px-5 sm:px-10">
        <Link
          href="/home"
          className={cn(
            "flex items-center gap-1.5 py-4 text-3xl font-black tracking-tighter",
            hideMobileHeader && "max-md:hidden",
          )}
        >
          <Disc3 aria-hidden className="size-8 fill-accent" />
          deeg
        </Link>
        <nav
          aria-label="Primary"
          className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-background px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:static md:bg-transparent md:ml-auto md:gap-1 md:border-0 md:p-0"
        >
          {items.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
              className={cn(
                "relative motion-safe:transition-colors motion-safe:duration-200 flex min-w-0 flex-1 flex-col items-center gap-1 rounded-xl py-2 text-xs font-semibold md:flex-auto md:flex-row md:gap-2 md:rounded-full md:px-3 md:py-3 md:text-sm lg:px-5",
                path === href
                  ? "text-primary-foreground"
                  : "text-muted-foreground hover:bg-black/5",
              )}
            >
              {highlight(path === href)}
              <Icon size={19} aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
        <InstallButton className={cn("ml-auto max-md:mr-2 md:ml-3", hideMobileHeader && "max-md:hidden")} />
        <Link
          href="/profile"
          aria-label="Profile"
          aria-current={path === "/profile" ? "page" : undefined}
          className={cn(
            "relative motion-safe:transition-colors motion-safe:duration-200 max-md:isolate rounded-full border p-3 md:ml-3",
            hideMobileHeader && "max-md:hidden",
            path === "/profile"
              ? "text-primary-foreground"
              : "hover:bg-black/5",
          )}
        >
          {highlight(path === "/profile")}
          <UserRound aria-hidden size={20} />
        </Link>
      </div>
    </header>
  );
}
