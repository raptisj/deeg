import { publicAlbumsEnabled } from "@/server/public-albums";
import Link from "next/link";
import { ArrowLeft, Disc3, MapPin, Store } from "lucide-react";
import { notFound } from "next/navigation";
import { CityGuideSearch } from "@/features/shops/city-guide-search";
import { ShopViewSwitch } from "@/features/shops/shop-view-switch";
import { ShopDirectory } from "@/features/shops/directory";
import { PublicShops } from "@/features/shops/public-shops";
import type { PublicBranch } from "@/lib/shops";
import { cityGuides, otherCityShops, walkingRoute } from "@/lib/city-guide";
import { canonical, discover } from "./data";

export async function DirectoryPage({ slug }: { slug?: string }) {
  const { signedIn, enabled, branches, directory } = await discover(slug);
  const guides = cityGuides(directory ?? []);
  const branch = slug && branches?.[0];
  const alternatives =
    branch && directory ? otherCityShops(branch, directory) : undefined;
  const guide =
    slug &&
    guides.find((city) => city.branches.some((shop) => shop.slug === slug));
  const listPath = enabled ? "/discover/shops" : "/discover";
  if (!signedIn && slug && branches?.length === 0) notFound();
  const url =
    enabled && slug && branches?.length
      ? canonical("/discover/shops/" + slug)
      : undefined;
  const fallback =
    branches === null ? (
      <p role="alert">
        Record shops are temporarily unavailable. Please try again shortly.
      </p>
    ) : (
      (!slug || url) && (
        <PublicShops
          listPath={listPath}
          branches={branches}
          url={url}
          signedIn={signedIn}
        />
      )
    );
  const content = (
    <>
      {!slug && (
        <>
          {enabled ? (
            <nav
              aria-label="Shop directory"
              className="flex items-center justify-between gap-3 font-semibold"
            >
              <Link
                href="/discover"
                prefetch={false}
                className="inline-flex items-center gap-2 hover:underline"
              >
                <ArrowLeft size={18} aria-hidden /> Discover
              </Link>
              {guides.length > 0 && (
                <Link
                  href="/discover#guides-heading"
                  prefetch={false}
                  className="inline-flex items-center gap-2 hover:underline"
                >
                  <MapPin size={18} aria-hidden /> View guides
                </Link>
              )}
            </nav>
          ) : (
            <h1>Discover</h1>
          )}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 ${enabled ? "my-5" : "mt-7 mb-4"}`}
          >
            {enabled ? (
              <h1 className="max-sm:text-2xl">Record shops</h1>
            ) : (
              <h2 className="text-xl font-bold">Record shops</h2>
            )}
            <ShopViewSwitch />
          </div>
        </>
      )}
      {signedIn ? (
        <ShopDirectory
          listPath={listPath}
          slug={slug}
          shareUrl={url}
          fallback={enabled ? fallback : null}
        />
      ) : (
        fallback
      )}
      {branch && alternatives && alternatives.branches.length > 0 && (
        <section className="mt-9 space-y-3 wrap-anywhere">
          <h2 className="text-xl font-bold">
            Other shops in {alternatives.place}
          </h2>
          <p className="text-muted-foreground">
            Check walking routes from {branch.name} in Google Maps.
          </p>
          <RouteCards from={branch} shops={alternatives.branches.slice(0, 3)} />
          {alternatives.branches.length > 3 && (
            <details>
              <summary className="cursor-pointer py-3 font-semibold">
                More shops in {alternatives.place} (
                {alternatives.branches.length - 3})
              </summary>
              <RouteCards
                from={branch}
                shops={alternatives.branches.slice(3)}
              />
            </details>
          )}
          {guide && <GuideLink guide={guide} />}
        </section>
      )}
    </>
  );
  return (
    <DiscoverFrame
      signedIn={signedIn}
      signIn={slug ? "/sign-in?shop=" + slug : "/sign-in"}
    >
      {content}
    </DiscoverFrame>
  );
}

function RouteCards({
  from,
  shops,
}: {
  from: PublicBranch;
  shops: PublicBranch[];
}) {
  return (
    <ul className="grid gap-3 md:grid-cols-3">
      {shops.map((shop) => (
        <li
          key={shop.slug}
          className="flex flex-col rounded-2xl border bg-card p-5"
        >
          <Link
            href={"/discover/shops/" + shop.slug}
            prefetch={false}
            className="mb-3 grow hover:underline"
          >
            <strong>{shop.name}</strong>
            <span className="mt-1 block text-sm text-muted-foreground">
              {shop.address} · {shop.neighbourhood}
            </span>
          </Link>
          <a
            href={walkingRoute(from, shop)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 py-2 font-semibold hover:underline"
          >
            <MapPin size={16} aria-hidden /> Walking route
            <span className="sr-only"> to {shop.name}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function GuideLink({
  guide,
}: {
  guide: ReturnType<typeof cityGuides>[number];
}) {
  return (
    <Link
      href={guide.path}
      prefetch={false}
      className="mb-5 inline-flex items-center gap-2 py-2 font-semibold underline underline-offset-4"
    >
      <MapPin size={18} aria-hidden /> Explore the {guide.name} guide ·{" "}
      {guide.country}
    </Link>
  );
}

export async function DiscoverHub() {
  const { signedIn, branches } = await discover();
  const guides = cityGuides(branches ?? []);
  return (
    <DiscoverFrame signedIn={signedIn}>
      <h1>Discover</h1>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <Link
          href="/discover/shops"
          prefetch={false}
          className="rounded-2xl border bg-card p-6 hover:border-foreground"
        >
          <Store aria-hidden />
          <h2 className="mt-5 text-xl font-bold">Browse record shops</h2>
          <p className="mt-1 text-muted-foreground">
            Search all cities, neighbourhoods and addresses.
          </p>
        </Link>
        {publicAlbumsEnabled() && (
          <Link
            href="/discover/albums"
            prefetch={false}
            className="rounded-2xl border bg-card p-6 hover:border-foreground"
          >
            <Disc3 aria-hidden />
            <h2 className="mt-5 text-xl font-bold">Browse albums</h2>
            <p className="mt-1 text-muted-foreground">
              Search by artist or album title.
            </p>
          </Link>
        )}
      </div>
      {guides.length > 0 && (
        <CityGuideSearch
          guides={guides.map(({ path, name, country, branches }) => ({
            path,
            name,
            country,
            count: branches.length,
            aliases: [
              ...new Set(branches.flatMap((shop) => [shop.city, shop.country])),
            ],
          }))}
        />
      )}
    </DiscoverFrame>
  );
}

export function DiscoverFrame({
  signedIn,
  signIn = "/sign-in",
  children,
}: {
  signedIn: boolean;
  signIn?: string;
  children: React.ReactNode;
}) {
  if (signedIn) return children;
  return (
    <>
      <header className="border-b">
        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-10">
          <Link
            href="/"
            className="flex items-center gap-2 text-3xl font-black tracking-tighter"
          >
            <Disc3 aria-hidden className="size-8 fill-accent" />
            deeg
          </Link>
          <Link className="font-semibold hover:underline" href={signIn}>
            Sign in
          </Link>
        </nav>
      </header>
      <main className="mx-auto max-w-6xl px-5 py-7 sm:px-10 md:py-12">
        {children}
      </main>
    </>
  );
}
