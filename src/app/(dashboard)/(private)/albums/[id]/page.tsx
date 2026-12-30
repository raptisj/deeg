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
const platforms = {
  spotify: {
    name: "Spotify",
    logo: (
      <>
        <circle cx="12" cy="12" r="12" fill="#1ed760" />
        <g fill="none" stroke="#111" strokeLinecap="round">
          <path d="M5 8.4c4.4-1.4 10.1-1 14 1.2" strokeWidth="2.1" />
          <path d="M5.9 12c4.1-1.2 8.6-.7 12 1.3" strokeWidth="1.8" />
          <path d="M6.6 15.4c3.4-.9 7.1-.6 10 1.1" strokeWidth="1.5" />
        </g>
      </>
    ),
  },
  youtube: {
    name: "YouTube",
    logo: (
      <>
        <path
          fill="#f03"
          d="M12 3.5c2.6 0 7.3.1 9 .6a3 3 0 0 1 2.3 2.2c.9 3.6.9 7.8 0 11.4a3 3 0 0 1-2.3 2.2c-3.5.8-14.5.8-18 0a3 3 0 0 1-2.3-2.2c-.9-3.6-.9-7.8 0-11.4A3 3 0 0 1 3 4.1c1.7-.5 6.4-.6 9-.6Z"
        />
        <path fill="white" d="M9.6 8.4v7.2L16 12Z" />
      </>
    ),
  },
  bandcamp: {
    name: "Bandcamp",
    logo: <path fill="#1da0c3" d="M0 19 7.5 5H24l-7.5 14Z" />,
  },
};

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
        <section
          aria-labelledby="stream-heading"
          className="border-t pt-6 md:border-0 md:pt-0"
        >
          <h2 id="stream-heading" className="text-xl font-bold">
            Find a stream
          </h2>
          <p className="mt-1 mb-3 text-sm text-muted-foreground">
            Search by artist and title.
          </p>
          {album.links.map(({ platform, url }) => (
            <a
              key={platform}
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 border-b py-3 font-semibold hover:underline"
            >
              <svg aria-hidden className="size-6 shrink-0" viewBox="0 0 24 24">
                {platforms[platform].logo}
              </svg>
              Search {platforms[platform].name}
              <ArrowUpRight aria-hidden className="ml-auto" size={18} />
            </a>
          ))}
        </section>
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
