"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareLink } from "@/components/share-link";
import { ShopSearch, type ShopQuery } from "./shop-search";
import { directions } from "@/lib/shop-map";
import { MenuSelect } from "@/components/ui/select";
import { ShopList } from "./shop-list";
import { ShopMap } from "./shop-map";
import { useShopView } from "./shop-view-switch";
import type { PublicBranch } from "@/lib/shops";

export function ShopContacts({ branch }: { branch: PublicBranch }) {
  const { contacts } = branch;
  const actions = [
    ["Directions", directions(branch)],
    ["Website", contacts.website],
    ["Instagram", contacts.instagram],
    ["Facebook", contacts.facebook],
    ["Discogs", contacts.discogs],
    ["Call", contacts.phone && "tel:" + contacts.phone],
    ["Email", contacts.email && "mailto:" + contacts.email],
  ] as const;
  return (
    <div
      aria-label="Shop links"
      role="group"
      className="flex flex-wrap gap-x-5 gap-y-1"
    >
      {actions.map(
        ([label, href]) =>
          href && (
            <a
              key={label}
              href={href}
              target={href.startsWith("https:") ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 py-2 font-semibold hover:underline"
            >
              {label === "Directions" && <MapPin size={16} aria-hidden />}
              {label} <ArrowUpRight size={16} aria-hidden />
            </a>
          ),
      )}
    </div>
  );
}

export function PublicShops({ listPath = "/discover", branches, url, signedIn }: {
  listPath?: string; branches: PublicBranch[]; url?: string; signedIn: boolean;
}) {
  const view = useShopView(url ? branches[0]?.slug : undefined);
  const [{ search, selectedSlug }, setQuery] = useState<ShopQuery>({
    search: view.restore?.search ?? "", selectedSlug: view.restore?.selectedSlug,
  });
  const [city, setCity] = useState(view.restore?.city ?? "");
  if (url) {
    const branch = branches[0];
    return <article className="space-y-5">
      <Link href={listPath + view.back} prefetch={false} className="inline-flex items-center gap-2 font-semibold hover:underline">
        <ArrowLeft size={18} aria-hidden /> Record shops
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-5 rounded-2xl bg-accent p-6 md:p-9">
        <div className="min-w-0 wrap-anywhere">
          <h1>{branch.name}</h1>
          <p className="mt-2 font-medium">{branch.address} · {branch.neighbourhood}, {branch.city}, {branch.country}</p>
        </div>
        {!signedIn && <Button asChild>
          <Link href={"/sign-in?shop=" + branch.slug}>Start digging</Link>
        </Button>}
      </div>
      <ShopContacts branch={branch} />
      <ShareLink label="Share shop" url={url} />
    </article>;
  }
  if (!branches.length) return <p className="mt-4">No record shops listed yet.</p>;
  const cities = [...new Set(branches.map(b => b.city))].sort((a,b) => a.localeCompare(b));
  const suggestions = branches.filter(b => (!city || b.city === city) && [b.name, b.address, b.neighbourhood, b.city, b.country]
    .join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const matches = selectedSlug ? suggestions.filter(b => b.slug === selectedSlug) : suggestions;
  const controls = (
    <div className={view.map ? "flex gap-2" : "flex flex-wrap gap-2"}>
      {view.styleUrl && cities.length > 1 && <MenuSelect aria-label="Filter by city" className={view.map ? "h-11 w-2/5 min-w-0 max-w-48 shrink-0 rounded-xl" : "w-full sm:w-48"}
        value={city || "*"} onValueChange={value => { setQuery({ search }); setCity(value === "*" ? "" : value); }}
        options={[{ value: "*", label: "All cities" }, ...cities.map(name => ({ value: name, label: name }))]} />}
      <div className={view.map ? "relative min-w-0 flex-1 md:max-w-md" : "relative min-w-0 w-full max-w-md"}>
        <ShopSearch label="Search record shops" placeholder="Search by shop, neighbourhood or city"
          search={search} matches={suggestions} onChange={setQuery} className={view.map ? "h-11 w-full rounded-xl border bg-card px-3" : "w-full rounded-xl border p-3"} />
      </div>
    </div>
  );
  return <div className="mt-4 space-y-4">
    {view.map ? (
      <ShopMap controls={controls} branches={matches} search={search} city={city} selectedSlug={selectedSlug} />
    ) : (
      <ShopList controls={controls} shops={matches} search={search} city={city} selectedSlug={selectedSlug}
        renderShop={branch => <li key={branch.slug}>
          <Link href={"/discover/shops/" + branch.slug} prefetch={false}
            className="group flex items-center justify-between gap-4 p-5 wrap-anywhere sm:p-6">
            <div>
              <span className="text-lg font-bold group-hover:underline">{branch.name}</span>
              <p className="mt-1 text-sm text-muted-foreground">
                {branch.address} · {branch.neighbourhood}, {branch.city}, {branch.country}
              </p>
            </div>
            <ArrowUpRight aria-hidden className="shrink-0" />
          </Link>
        </li>}
      />
    )}
    {!matches.length && <p role="status">No shops match your search.</p>}
  </div>;
}
