import { publicAlbumsEnabled } from "@/server/public-albums";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Disc3, MapPin, Store } from "lucide-react";
import { notFound } from "next/navigation";
import { ShopDirectory } from "@/features/shops/directory";
import { PublicShops } from "@/features/shops/public-shops";
import type { PublicBranch } from "@/lib/shops";
import { cityGuides, otherCityShops, walkingRoute } from "@/lib/city-guide";
import { canonical, discover } from "./data";

export async function DirectoryPage({ slug }: { slug?: string }) {
  const { signedIn, enabled, branches, directory } = await discover(slug);
  const guides = cityGuides(directory ?? []);
  const branch = slug && branches?.[0];
  const alternatives = branch && directory ? otherCityShops(branch, directory) : undefined;
  const guide = slug && guides.find(city => city.branches.some(shop => shop.slug === slug));
  const listPath = enabled ? "/discover/shops" : "/discover";
  if (!signedIn && slug && branches?.length === 0) notFound();
  const url = enabled && slug && branches?.length ? canonical("/discover/shops/" + slug) : undefined;
  const fallback = branches === null
    ? <p role="alert">Record shops are temporarily unavailable. Please try again shortly.</p>
    : (!slug || url) && <PublicShops listPath={listPath} branches={branches} url={url} signedIn={signedIn} />;
  const content = <>
    {!slug && <>
      {enabled ? <>
        <Link href="/discover" prefetch={false} className="inline-flex items-center gap-2 font-semibold hover:underline">
          <ArrowLeft size={18} aria-hidden /> Discover
        </Link>
        <h1 className="my-5">Record shops</h1>
      </> : <>
        <h1>Discover</h1>
        <h2 className="mt-7 text-xl font-bold">Record shops</h2>
      </>}
      {guides.length > 0 && <nav aria-label="City guides" className="flex flex-wrap gap-x-6">
        {guides.map(guide => <GuideLink key={guide.slug} guide={guide} />)}
      </nav>}
    </>}
    {signedIn ? <ShopDirectory listPath={listPath} slug={slug} shareUrl={url} fallback={enabled ? fallback : null} /> : fallback}
    {branch && alternatives && alternatives.branches.length > 0 && <section className="mt-9 space-y-3 wrap-anywhere">
      <h2 className="text-xl font-bold">Other shops in {alternatives.place}</h2>
      <p className="text-muted-foreground">Check walking routes from {branch.name} in Google Maps.</p>
      <RouteCards from={branch} shops={alternatives.branches.slice(0, 3)} />
      {alternatives.branches.length > 3 && <details>
        <summary className="cursor-pointer py-3 font-semibold">More shops in {alternatives.place} ({alternatives.branches.length - 3})</summary>
        <RouteCards from={branch} shops={alternatives.branches.slice(3)} />
      </details>}
      {guide && <GuideLink guide={guide} />}
    </section>}
  </>;
  return <DiscoverFrame signedIn={signedIn} signIn={slug ? "/sign-in?shop=" + slug : "/sign-in"}>{content}</DiscoverFrame>;
}

function RouteCards({ from, shops }: { from: PublicBranch; shops: PublicBranch[] }) {
  return <ul className="grid gap-3 md:grid-cols-3">
    {shops.map(shop => <li key={shop.slug} className="flex flex-col rounded-2xl border bg-card p-5">
      <Link href={"/discover/shops/" + shop.slug} prefetch={false} className="mb-3 grow hover:underline">
        <strong>{shop.name}</strong>
        <span className="mt-1 block text-sm text-muted-foreground">{shop.address} · {shop.neighbourhood}</span>
      </Link>
      <a href={walkingRoute(from, shop)} target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-2 py-2 font-semibold hover:underline">
        <MapPin size={16} aria-hidden /> Walking route<span className="sr-only"> to {shop.name}</span>
      </a>
    </li>)}
  </ul>;
}

function GuideLink({ guide }: { guide: ReturnType<typeof cityGuides>[number] }) {
  return <Link href={guide.path} prefetch={false}
    className="mb-5 inline-flex items-center gap-2 py-2 font-semibold underline underline-offset-4">
    <MapPin size={18} aria-hidden /> Explore the {guide.name} guide · {guide.country}
  </Link>;
}

export async function DiscoverHub() {
  const { signedIn, branches } = await discover();
  const guides = cityGuides(branches ?? []);
  return <DiscoverFrame signedIn={signedIn}>
    <h1>Discover</h1>
    <div className="mt-6 grid gap-4 sm:grid-cols-2">
      <Link href="/discover/shops" prefetch={false} className="rounded-2xl border bg-card p-6 hover:border-foreground">
        <Store aria-hidden /><h2 className="mt-5 text-xl font-bold">Browse record shops</h2>
        <p className="mt-1 text-muted-foreground">Search all cities, neighbourhoods and addresses.</p>
      </Link>
      {publicAlbumsEnabled() && <Link href="/discover/albums" prefetch={false}
        className="rounded-2xl border bg-card p-6 hover:border-foreground">
        <Disc3 aria-hidden /><h2 className="mt-5 text-xl font-bold">Browse albums</h2>
        <p className="mt-1 text-muted-foreground">Search by artist or album title.</p>
      </Link>}
    </div>
    {guides.length > 0 && <section className="mt-8">
      <h2 className="mb-4 text-xl font-bold">City guides</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        {guides.map(guide => <Link key={guide.slug} href={guide.path} prefetch={false}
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
              <span>{guide.country} · {guide.branches.length} shops</span>
            </p>
          </div>
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-card text-foreground group-hover:bg-foreground group-hover:text-card">
            <ArrowRight aria-hidden size={19} />
          </span>
        </Link>)}
      </div>
    </section>}
  </DiscoverFrame>;
}

export function DiscoverFrame({ signedIn, signIn = "/sign-in", children }: {
  signedIn: boolean; signIn?: string; children: React.ReactNode;
}) {
  if (signedIn) return children;
  return <>
    <header className="border-b">
      <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-10">
        <Link href="/" className="flex items-center gap-2 text-3xl font-black tracking-tighter">
          <Disc3 aria-hidden className="size-8 fill-accent" />deeg
        </Link>
        <Link className="font-semibold hover:underline" href={signIn}>Sign in</Link>
      </nav>
    </header>
    <main className="mx-auto max-w-6xl px-5 py-7 sm:px-10 md:py-12">{children}</main>
  </>;
}
