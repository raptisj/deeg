import { publicAlbumsEnabled } from "@/server/public-albums";
import Link from "next/link";
import { Disc3 } from "lucide-react";
import { notFound } from "next/navigation";
import { ShopDirectory } from "@/features/shops/directory";
import { PublicShops } from "@/features/shops/public-shops";
import { canonical, discover } from "./data";

export async function DirectoryPage({ slug }: { slug?: string }) {
  const { signedIn, enabled, branches } = await discover(slug);
  if (!signedIn && slug && branches?.length === 0) notFound();
  const url = enabled && slug && branches?.length ? canonical("/discover/shops/" + slug) : undefined;
  const fallback = branches === null
    ? <p role="alert">Record shops are temporarily unavailable. Please try again shortly.</p>
    : (!slug || url) && <PublicShops branches={branches} url={url} signedIn={signedIn} />;
  const content = <>
    {!slug && <>
      <h1>Discover</h1>
      {publicAlbumsEnabled() && <Link href="/discover/albums" prefetch={false}
        className="mt-4 inline-flex items-center gap-2 font-semibold underline underline-offset-4">
        <Disc3 size={18} aria-hidden /> Browse albums
      </Link>}
      <h2 className="mt-7 text-xl font-bold">Record shops</h2>
    </>}
    {signedIn ? <ShopDirectory slug={slug} shareUrl={url} fallback={enabled ? fallback : null} /> : fallback}
  </>;
  return <DiscoverFrame signedIn={signedIn} signIn={slug ? "/sign-in?shop=" + slug : "/sign-in"}>{content}</DiscoverFrame>;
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
