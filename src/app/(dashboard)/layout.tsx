import { DashboardQueries } from "@/components/dashboard-queries";
import { requireUser } from "@/server/session";
import { Disc3, Settings } from "lucide-react";
import Link from "next/link";
import { Navigation } from "@/components/navigation";

export default async function Dashboard({
  children,
}: {
  children: React.ReactNode;
}) {
  const owner = await requireUser();
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only">
        Skip to content
      </a>
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-10">
          <Link
            href="/discover"
            className="flex items-center gap-1.5 text-3xl font-black tracking-tighter"
          >
            <Disc3 aria-hidden className="size-8 fill-accent" />
            deeg
          </Link>
          <Navigation />
          <Link
            aria-label="Settings"
            href="/settings"
            className="rounded-full border p-3 hover:bg-white"
          >
            <Settings aria-hidden size={20} />
          </Link>
        </div>
      </header>
      <main
        id="main"
        className="mx-auto max-w-6xl px-5 pt-7 pb-36 sm:px-10 md:py-12"
      >
        <DashboardQueries key={owner.id}>{children}</DashboardQueries>
      </main>
    </>
  );
}
