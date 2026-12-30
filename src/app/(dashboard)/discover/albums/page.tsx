import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { z } from "zod";
import { mbid } from "@/lib/metadata";
import { albumPath } from "@/lib/public-album";
import { optionalUser } from "@/server/session";
import { publicAlbumsEnabled } from "@/server/public-albums";
import { AlbumThumbnail } from "@/features/discovery/album-thumbnail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DiscoverFrame } from "../view";
import { canonical, publicReads } from "../data";

type Props = PageProps<"/discover/albums">;
const filters = z.object({
  q: z.string().trim().max(100).regex(/^[^\p{Cc}]*$/u).default(""),
  after: mbid.optional(),
});

export async function generateMetadata({ searchParams }: Props) {
  const { q, after } = await searchParams;
  return {
    title: "Browse albums",
    description: "Explore verified albums by artist or title in the deeg catalogue.",
    ...(q || after ? { robots: { index: false } } : { alternates: { canonical: canonical("/discover/albums") } }),
  };
}

export default async function Catalogue({ searchParams }: Props) {
  const params = filters.safeParse(await searchParams).data;
  if (!publicAlbumsEnabled() || !params) notFound();
  const owner = await optionalUser();
  const result = await publicReads().readAdmitted({ page: "catalogue", query: params.q, after: params.after });
  const catalogue = result.status === 200 && result.data && "items" in result.data ? result.data : null;
  return <DiscoverFrame signedIn={!!owner}>
    <Link href="/discover" className="inline-flex items-center gap-2 font-semibold hover:underline">
      <ArrowLeft size={18} aria-hidden /> Discover
    </Link>
    <h1 className="mt-5">Albums</h1>
    <form className="my-6 flex gap-2" action="/discover/albums">
      <Input name="q" type="search" defaultValue={params.q} placeholder="Artist or album title"
        aria-label="Artist or album title" maxLength={100} className="w-full max-w-lg rounded-xl border p-3" />
      <Button type="submit">Search</Button>
    </form>
    {!catalogue ? <p role="alert">Albums are temporarily unavailable. Please try again shortly.</p>
      : !catalogue.items.length ? <p>{params.q ? "No matching albums." : "No albums listed yet."}</p>
      : <ul className="grid gap-3 md:grid-cols-2">
        {catalogue.items.map(album => <li key={album.musicbrainzId}>
          <Link href={albumPath(album)} prefetch={false}
            className="group flex h-full items-center gap-4 rounded-2xl border bg-card p-5 hover:border-foreground">
            <AlbumThumbnail key={album.artworkUrl} url={album.artworkUrl} />
            <div className="min-w-0 grow wrap-anywhere">
              <h2 className="text-lg font-bold group-hover:underline">{album.title}</h2>
              <p className="text-muted-foreground">{album.artist}{album.firstReleaseDate && " · " + album.firstReleaseDate.slice(0, 4)}</p>
            </div>
            <ArrowRight size={18} className="shrink-0" aria-hidden />
          </Link>
        </li>)}
      </ul>}
    {catalogue?.next && <Link prefetch={false} href={{ pathname: "/discover/albums", query: { q: params.q, after: catalogue.next } }}
      className="mt-6 inline-flex items-center gap-2 font-semibold hover:underline">Next albums <ArrowRight size={18} aria-hidden /></Link>}
  </DiscoverFrame>;
}
