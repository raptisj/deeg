import { Suspense } from "react";
import { AlbumCover } from "@/features/discovery/album-cover";
import { albumArtwork } from "@/server/services/artwork";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BadgeCheck } from "lucide-react";
import { Card } from "@/components/ui/card";
import { getDb } from "@/db";
import { requireUser } from "@/server/session";
import { albumService } from "@/server/services/albums";
import { readAIConfig } from "@/server/ai/config";
import { BookmarkButton } from "@/features/discovery/bookmark-button";
import { Related } from "@/features/discovery/related";
import { AlbumInsights } from "@/features/discovery/album-insights";

export const metadata = { title: "Album details" };
const platforms = { spotify: "Spotify", youtube: "YouTube", bandcamp: "Bandcamp" };

async function Artwork({ group, title }: { group: string; title: string }) {
  const url = await albumArtwork(getDb(), group);
  return <AlbumCover key={url} url={url} title={title} />;
}

export default async function AlbumDetails({ params }: PageProps<"/albums/[id]">) {
  const owner = await requireUser();
  const album = await albumService(getDb(), owner, readAIConfig(process.env)).read((await params).id);
  const back = <Link href="/discover" className="mb-5 inline-flex items-center gap-2 font-medium hover:underline">
    <ArrowLeft size={18} aria-hidden />Discover
  </Link>;
  if (!album) return (
    <>
      {back}
      <h1>Album details</h1>
      <p className="mt-4">This album isn’t available. Confirm a scan to view it here.</p>
    </>
  );
  return (
    <>
      {back}
      <div className="relative isolate overflow-hidden rounded-2xl bg-accent p-6 sm:p-10">
        {process.env.COVER_ART_ENABLED === "true" ? (
          <Suspense key={album.id} fallback={<AlbumCover url={null} title={album.title} />}>
            <Artwork group={album.musicbrainzId} title={album.title} />
          </Suspense>
        ) : (
          <div aria-hidden className="vinyl absolute -right-16 top-1/2 -z-10 hidden size-80 -translate-y-1/2 rounded-full shadow-xl md:block" />
        )}
        <div className="space-y-3 wrap-anywhere md:mr-64">
          <p className="flex items-center gap-2 text-sm font-semibold">
            <BadgeCheck aria-hidden size={18} />Verified with
            <a href={album.provenance.url} target="_blank" rel="noopener noreferrer" className="underline">MusicBrainz</a>
          </p>
          <h1>{album.title}</h1>
          <p className="text-2xl font-medium">{album.artist}</p>
          <p>First release · {album.firstReleaseDate ?? "Unknown"}</p>
          <BookmarkButton albumId={album.id} bookmarkId={album.bookmarkId} />
        </div>
      </div>
      <div className="mt-6 grid items-start gap-6 md:grid-cols-[minmax(0,1fr)_18rem]">
        {album.hasScan || album.insights ? (
          <AlbumInsights key={album.id + (album.insights?.createdAt ?? "")} albumId={album.id} initial={album.insights} />
        ) : (
          <Card className="gap-2 px-6">
            <h2 className="text-xl font-bold">AI interpretation</h2>
            <p><Link className="underline" href="/discover">Scan this album again</Link> to generate insights.</p>
          </Card>
        )}
        <Card className="gap-3 px-6">
          <h2 className="text-xl font-bold">Find a stream</h2>
          <p className="text-sm text-muted-foreground">Search by artist and title. Availability varies.</p>
          {album.links.map(({ platform, url }) => (
            <a key={platform} href={url} target="_blank" rel="noopener noreferrer"
              className="flex items-center justify-between border-t pt-3 pb-1 font-semibold hover:underline">
              Search {platforms[platform]}<ArrowUpRight aria-hidden size={18} />
            </a>
          ))}
        </Card>
      </div>
      <Related key={album.id + (album.insights?.createdAt ?? "")} albumId={album.id} hasInsights={!!album.insights} />
    </>
  );
}
