"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { normalize } from "@/lib/shop-location";

type Guide = { path: string; name: string; country: string; count: number; aliases: string[] };

export function CityGuideSearch({ guides }: { guides: Guide[] }) {
  const [query, setQuery] = useState("");
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const matches = guides.filter(guide => {
    const text = normalize([guide.name, guide.country, ...guide.aliases].join(" "));
    return terms.every(term => text.includes(term));
  });

  return <section className="mt-8" aria-labelledby="guides-heading">
    <h2 id="guides-heading" className="mb-4 text-xl font-bold">City guides</h2>
    <div className="relative mb-4 sm:max-w-sm">
      <Search aria-hidden size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground" />
      <Input type="search" aria-label="Search city guides" placeholder="Search by city or country"
        className="h-12 w-full rounded-xl border bg-card pr-3 pl-11"
        value={query} onChange={event => setQuery(event.target.value)} />
    </div>
    <p role="status" className={matches.length ? "sr-only" : "text-muted-foreground"}>
      {matches.length ? `${matches.length} city ${matches.length === 1 ? "guide" : "guides"}` : "No city guides match your search."}
    </p>
    <div className="grid gap-3 sm:grid-cols-2">
      {matches.map(guide => <Link key={guide.path} href={guide.path} prefetch={false}
        className="group relative isolate flex items-center justify-between gap-3 overflow-hidden rounded-2xl bg-[#e6ece2] px-5 py-5 transition-colors hover:bg-[#dbe6d6] sm:p-6">
        <svg aria-hidden viewBox="0 0 170 120" className="absolute inset-y-0 right-0 -z-10 h-full w-40 mask-l-from-40% mask-l-to-100%" preserveAspectRatio="xMaxYMid slice">
          <g fill="none" stroke="#fffefa" strokeWidth="2" opacity=".8">
            <path d="M25 0l44 120M62 0l46 120M93 0l77 47M0 70l96-37 74 68M0 97l91-34M128 0L82 39M139 120l31-31M144 0l26 16" />
            <path strokeWidth="5" d="M0 20l64 25 36 50 70-76M52 120l48-25 70 24" />
          </g>
        </svg>
        <div className="min-w-0 wrap-anywhere">
          <h3 className="text-2xl font-bold tracking-tight">{guide.name}<span className="sr-only"> record shops</span></h3>
          <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-[#465443]">
            <MapPin aria-hidden size={15} className="shrink-0" />
            <span>{guide.country} · {guide.count} shops</span>
          </p>
        </div>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-foreground group-hover:bg-foreground group-hover:text-card">
          <ArrowRight aria-hidden size={19} />
        </span>
      </Link>)}
    </div>
  </section>;
}
