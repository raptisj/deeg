import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import { notFound } from "next/navigation";
import { ShareLink } from "@/components/share-link";
import { ShopContacts } from "@/features/shops/public-shops";
import { cityGuides } from "@/lib/city-guide";
import { normalize } from "@/lib/shop-location";
import { canonical, discover } from "../../data";
import { DiscoverFrame } from "../../view";

type Props = PageProps<"/discover/cities/[slug]">;

async function loadGuide({ params }: Props) {
  if (process.env.PUBLIC_DISCOVER_ENABLED !== "true") notFound();
  const { slug } = await params;
  const { branches, signedIn } = await discover();
  if (!branches) return { signedIn, guide: null };
  const guide = cityGuides(branches).find(city => city.slug === slug);
  if (!guide) notFound();
  return { signedIn, guide };
}

export async function generateMetadata(props: Props) {
  const { guide } = await loadGuide(props);
  if (!guide) return { robots: { index: false } };
  return {
    title: "Record shops in " + guide.name + ", " + guide.country,
    description: `Plan a visit to ${guide.name}. Browse record shops by neighbourhood, find addresses and get directions.`,
    alternates: { canonical: canonical(guide.path) },
  };
}

export default async function CityPage(props: Props) {
  const { signedIn, guide } = await loadGuide(props);
  if (!guide) return <DiscoverFrame signedIn={signedIn}>
    <p role="alert">This guide is temporarily unavailable. Please try again shortly.</p>
  </DiscoverFrame>;
  const areas = Object.values(Object.groupBy(guide.branches, branch => normalize(branch.neighbourhood)))
    .filter(group => !!group).sort((a, b) => a[0].neighbourhood.localeCompare(b[0].neighbourhood, "en"));
  return <DiscoverFrame signedIn={signedIn}>
    <nav className="mb-5 flex flex-wrap gap-5 font-semibold" aria-label="Shop navigation">
      <Link href="/discover" prefetch={false} className="inline-flex items-center gap-2 hover:underline">
        <ArrowLeft size={18} aria-hidden /> Discover
      </Link>
      <Link href="/discover/shops" prefetch={false} className="hover:underline">All record shops</Link>
    </nav>
    <div className="rounded-2xl bg-accent p-6 md:p-9">
      <p className="mb-3 font-semibold">City guide · {guide.country}</p>
      <h1>Record shops in {guide.name}</h1>
      <p className="my-3">{guide.branches.length} shops · {areas.length} {areas.length === 1 ? "neighbourhood" : "neighbourhoods"}</p>
      <ShareLink label="Share guide" url={canonical(guide.path)} />
    </div>
    {areas.length > 1 && <nav aria-label="Neighbourhoods" className="mt-5 flex flex-wrap gap-2">
      {areas.map(([first], index) => <a key={first.slug} href={"#area-" + index}
        className="rounded-full border bg-card px-4 py-2 font-semibold wrap-anywhere hover:border-foreground">
        {first.neighbourhood}
      </a>)}
    </nav>}
    {areas.map((shops, index) => <section key={shops[0].slug} id={"area-" + index}
      className="mt-8 scroll-mt-6 wrap-anywhere">
      <h2 className="mb-3 text-xl font-bold">{shops[0].neighbourhood}</h2>
      <ul className="grid gap-3 md:grid-cols-2">
        {shops.map(branch => <li key={branch.slug} className="rounded-2xl border bg-card p-5">
          <Link href={"/discover/shops/" + branch.slug} prefetch={false}
            className="flex items-center justify-between gap-3 text-lg font-bold hover:underline">
            {branch.name}<ArrowUpRight aria-hidden className="shrink-0" />
          </Link>
          <p className="my-2 text-muted-foreground">{branch.address}</p>
          <ShopContacts branch={branch} />
        </li>)}
      </ul>
    </section>)}
  </DiscoverFrame>;
}
