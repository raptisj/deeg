import { requireUser } from "@/server/session";
import { ArrowUpRight, Disc3, ScanLine } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Discover" };

function Sleeve() {
  return (
    <div aria-hidden className="relative my-4 aspect-[1.45] w-52 -rotate-6 sm:w-64 lg:w-80">
      <div className="vinyl absolute right-0 aspect-square h-full rounded-full shadow-xl" />
      <svg viewBox="0 0 200 200" className="relative h-full shadow-xl">
        <rect width="200" height="200" fill="#ffeaaa" />
        <circle cx="125" cy="79" r="52" fill="#ff6137" />
        {Array.from({ length: 19 }, (_, i) => (
          <path key={i} d="M-5 80 Q50 55 95 102 T205 95" transform={`translate(0 ${i * 8})`}
            fill="none" stroke="#20211f" strokeWidth="5" />
        ))}
      </svg>
    </div>
  );
}

export default async function Discover() {
  await requireUser();
  return (
    <>
      <h1>Discover</h1>
      <Card className="mt-6 overflow-hidden border-0 bg-accent py-8 md:py-12">
        <CardContent className="flex flex-col-reverse items-center justify-between gap-6 text-center md:flex-row md:px-14 md:text-left">
          <div>
            <h2 className="max-w-sm text-3xl font-bold tracking-tight lg:text-5xl">
              What’s behind the cover?
            </h2>
            <p className="mt-4 max-w-xs">Identify an album from its cover and explore its sound.</p>
            <button disabled className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-semibold text-primary-foreground">
              <ScanLine aria-hidden size={20} />Scanning coming soon
            </button>
          </div>
          <Sleeve />
        </CardContent>
      </Card>
      <div className="mt-9 mb-4 flex items-center justify-between">
        <h2 className="text-xl font-bold">Recent scans</h2>
        <Link href="/history" className="flex items-center gap-1 py-2 text-sm font-medium hover:underline">
          View history <ArrowUpRight aria-hidden size={16} />
        </Link>
      </div>
      <Card className="items-center gap-2 border-dashed py-10 text-muted-foreground">
        <Disc3 aria-hidden size={30} />No scans yet
      </Card>
    </>
  );
}
