import { StreamLinks } from "@/features/discovery/stream-links";
import { publicAlbumsEnabled } from "@/server/public-albums";
import { albumPath } from "@/lib/public-album";
import { analyticsEnabled } from "@/server/analytics";
import { AlbumShopSummary, DiscoveredAt } from "@/features/shops/directory";
import { AlbumCredits } from "@/features/discovery/album-credits";
import { creditFlags } from "@/server/services/credits";
import { creditRepository } from "@/server/repositories/credits";
import { AlbumBack } from "@/features/discovery/list-navigation";
import { Suspense } from "react";
import { AlbumCover } from "@/features/discovery/album-cover";
import { albumArtwork } from "@/server/services/artwork";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, BadgeCheck } from "lucide-react";
import { getDb } from "@/db";
import { requireUser } from "@/server/session";
import { albumService } from "@/server/services/albums";
import { readAIConfig } from "@/server/ai/config";
import { LibraryButton } from "@/features/discovery/library-button";
import { Related } from "@/features/discovery/related";
import { ProvisionalAlbum } from "@/features/discovery/provisional-album";
import { AlbumInsights } from "@/features/discovery/album-insights";

export const metadata = { title: "Album details" };

async function Artwork({ group, title }: { group: string; title: string }) {
  const url = await albumArtwork(getDb(), group);
  return <AlbumCover key={url} url={url} title={title} />;
}

export default async function AlbumDetails({
  params,
}: PageProps<"/albums/[id]">) {
  const owner = await requireUser();
  const album = await albumService(
    getDb(),
    owner,
    readAIConfig(process.env),
  ).read((await params).id);
  if (!album)
    return (
      <>
        <Link
          href="/home"
          className="mb-5 inline-flex items-center gap-2 font-medium hover:underline"
        >
          <ArrowLeft size={18} aria-hidden />
          Home
        </Link>
        <h1>Album details</h1>
        <p className="mt-4">
          This album isn’t available. Scan a cover or verify a search to view it here.
        </p>
      </>
    );

  const fallback = <AlbumCover url={null} title={album.title} />;
  const flags = creditFlags();
  const credits = album.musicbrainzId && (flags.display || flags.fetch)
    ? await creditRepository(getDb(), album.id, album.musicbrainzId).read() : null;
  const insights = <AlbumInsights
    key={JSON.stringify([album.id, album.insights?.revision, album.insights?.genreSource, album.insights?.genres])}
    source={album.provenance?.url} albumId={album.id} initial={album.insights}
  />;
  return (
    <article className="mx-auto max-w-md md:max-w-none">
      <div className="-mx-2.5 -mt-4 mb-3 grid grid-cols-[1fr_auto_1fr] items-center md:mb-5">
        <AlbumBack />
        <LibraryButton albumId={album.id} libraryItemId={album.libraryItemId} status={album.libraryStatus} title={album.title} />
      </div>
      <div className="grid items-start gap-6 md:grid-cols-[36%_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:gap-x-10 lg:gap-x-14">
        {album.musicbrainzId && process.env.COVER_ART_ENABLED === "true" ? (
          <Suspense key={album.id} fallback={fallback}>
            <Artwork group={album.musicbrainzId} title={album.title} />
          </Suspense>
        ) : (
          fallback
        )}
        <div className="min-w-0 wrap-anywhere md:col-start-2 md:row-span-2 md:row-start-1">
          <h1 className="text-[2.5rem] leading-[1.08] font-extrabold tracking-[-.035em] md:text-5xl lg:text-6xl">
            {album.title}
          </h1>
          <p className="mt-2 mb-5 text-xl font-medium text-muted-foreground md:text-2xl">
            {album.artist}
            {album.firstReleaseDate && (
              <>
                {" "}
                ·{" "}
                <time dateTime={album.firstReleaseDate}>
                  {album.firstReleaseDate.slice(0, 4)}
                </time>
              </>
            )}
          </p>
          {publicAlbumsEnabled() && album.musicbrainzId && album.provenance && (
            <Link href={albumPath({ artist: album.artist, title: album.title, musicbrainzId: album.musicbrainzId })}
              prefetch={false} className="mb-4 inline-flex items-center gap-1 text-sm font-semibold hover:underline">
              View public album <ArrowUpRight size={16} aria-hidden />
            </Link>
          )}
          <AlbumShopSummary albumId={album.id} />
          {album.provenance ? insights : (
            <ProvisionalAlbum key={album.id} id={album.id} hasInsights={!!album.insights}
              updatedAt={album.updatedAt}>
              {insights}
            </ProvisionalAlbum>
          )}
          {album.provenance && (
          <p className="mt-6 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <BadgeCheck aria-hidden size={17} />
            Verified with
            <a
              href={album.provenance.url}
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              MusicBrainz
            </a>
            <span className="border-l pl-2">
              First release · {album.firstReleaseDate ?? "Unknown"}
            </span>
          </p>
          )}
        </div>
        <StreamLinks links={album.links} />
      </div>
      <DiscoveredAt savedAt={album.savedAt} albumId={album.id} libraryItemId={album.libraryItemId} />
      {credits && <AlbumCredits key={album.id} albumId={album.id} initial={{
        details: flags.display ? credits.details : null,
        stale: credits.stale, refresh: flags.fetch && credits.refresh,
      }} />}
      <Related
        analytics={analyticsEnabled()}
        connections={flags.connections}
        key={JSON.stringify([album.id, album.insights?.revision, album.insights?.genreSource, album.insights?.genres])}
        albumId={album.id}
        hasInsights={!!album.insights}
      />
    </article>
  );
}
