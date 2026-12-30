"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, MapPin, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PublicBranch } from "@/lib/shops";

export function ShopContacts({ branch }: { branch: PublicBranch }) {
  const { address, city, country, contacts } = branch;
  const params = new URLSearchParams({
    api: "1",
    destination: [address, city, country].join(", "),
  });
  const actions = [
    ["Directions", "https://www.google.com/maps/dir/?" + params],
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

export function ShareShop({ url }: { url: string }) {
  const [message, setMessage] = useState("");
  async function share() {
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setMessage("Link copied");
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError")) setMessage(url);
    }
  }
  return <div className="flex flex-wrap items-center gap-3">
    <Button variant="action" size="auto" onClick={share}>
      <Share2 size={16} aria-hidden /> Share shop
    </Button>
    <span role="status" className="text-sm wrap-anywhere select-all">{message}</span>
  </div>;
}

export function PublicShops({ branches, url, signedIn }: {
  branches: PublicBranch[]; url?: string; signedIn: boolean;
}) {
  const [query, setQuery] = useState("");
  if (url) {
    const branch = branches[0];
    return <article className="space-y-5">
      <Link href="/discover" className="inline-flex items-center gap-2 font-semibold hover:underline">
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
      <ShareShop url={url} />
    </article>;
  }
  if (!branches.length) return <p className="mt-4">No record shops listed yet.</p>;
  const matches = branches.filter(b => [b.name, b.address, b.neighbourhood, b.city, b.country]
    .join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="mt-4 space-y-4">
    <Input type="search" aria-label="Search record shops" placeholder="Search by shop, neighbourhood or city"
      value={query} onChange={event => setQuery(event.target.value)} className="w-full max-w-md rounded-xl border p-3" />
    {matches.length ? <ul className="divide-y rounded-2xl border bg-card">
      {matches.map(branch => <li key={branch.slug}>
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
      </li>)}
    </ul> : <p role="status">No shops match your search.</p>}
  </div>;
}
