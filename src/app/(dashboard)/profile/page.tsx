import { ChevronRight, History } from "lucide-react";
import Link from "next/link";
import { SettingsLink } from "@/components/settings-link";
import { AccountCard } from "./account-card";

export const metadata = { title: "Profile" };

export default function Profile() {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1>Profile</h1>
        <SettingsLink className="hidden md:inline-flex" />
      </div>
      <AccountCard />
      <Link
        href="/history"
        aria-labelledby="scan-history-title"
        aria-describedby="scan-history-description"
        className="mt-4 flex items-center gap-4 rounded-2xl border bg-card px-6 py-4 text-card-foreground hover:bg-accent/10"
      >
        <History aria-hidden className="size-5 shrink-0" />
        <span className="min-w-0 flex-1">
          <span id="scan-history-title" className="block font-semibold">Scan history</span>
          <span id="scan-history-description" className="block text-sm text-muted-foreground">
            Revisit the albums you’ve scanned.
          </span>
        </span>
        <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      </Link>
    </>
  );
}
