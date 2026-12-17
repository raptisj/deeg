import { requireUser } from "@/server/session";
import { Scanner } from "@/features/scanner/scanner";
import { scanLimits } from "@/server/scanner/limits";
import { Library } from "@/features/discovery/library";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";

export const metadata = { title: "Discover" };

function Sleeve() {
  return (
    <div aria-hidden className="relative my-1 aspect-square w-28 shrink-0 -rotate-6 md:my-4 md:aspect-[1.45] md:w-64 lg:w-80">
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
  const limits = scanLimits(process.env);
  return (
    <>
      <h1>Discover</h1>
      <Card className="mt-6 overflow-hidden border-0 bg-accent py-5 md:py-12">
        <CardContent className="flex flex-col items-center justify-between gap-3 text-center md:flex-row md:gap-6 md:px-14 md:text-left">
          <div className="min-w-0 w-full">
            <Scanner limits={limits ? { edge: limits.edge, bytes: limits.bytes } : null}>
              <h2 className="mx-auto max-w-sm text-2xl font-bold tracking-tight md:mx-0 md:text-3xl lg:text-5xl">
                What’s behind the cover?
              </h2>
              <p className="mx-auto mt-2 max-w-xs md:mx-0 md:mt-4">Photograph a vinyl or CD cover, or choose an image from your gallery.</p>
            </Scanner>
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
      <Library collection="scans" recent />
    </>
  );
}
