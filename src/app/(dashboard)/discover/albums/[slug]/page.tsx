import { cache } from "react";
import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BadgeCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShareLink } from "@/components/share-link";
import { AlbumCover } from "@/features/discovery/album-cover";
import { CreditDetails } from "@/features/discovery/credit-details";
import { getDb } from "@/db";
import { albumGroup, albumPath, albumSlug } from "@/lib/public-album";
import { publicAlbumsEnabled } from "@/server/public-albums";
import { optionalUser } from "@/server/session";
import { privateAlbumId } from "@/server/repositories/metadata";
import { listeningLinks } from "@/server/metadata/links";
import { canonical, publicReads } from "../../data";
import { DiscoverFrame } from "../../view";

type Props = PageProps<"/discover/albums/[slug]">;
const load = cache(async (slug: string) => {
  const group = albumGroup(slug);
  if (!publicAlbumsEnabled() || !group) notFound();
  const result = await publicReads().readAdmitted({ page: "album", group });
  if (result.status === 503) throw new Error("Catalogue unavailable");
  if (result.status !== 200 || !result.data || !("musicbrainzId" in result.data)) notFound();
  if (slug !== albumSlug(result.data)) permanentRedirect(albumPath(result.data));
  return result.data;
});

export async function generateMetadata({ params }: Props) {
  const album = await load((await params).slug);
  const title = album.title + " · " + album.artist;
  const year = album.firstReleaseDate?.slice(0, 4);
  const description = `${album.title} by ${album.artist}${year ? " (" + year + ")" : ""}. Explore this album on deeg.`;
  const url = canonical(albumPath(album));
  return { title, description, alternates: { canonical: url }, openGraph: { title, description, url } };
}

export default async function PublicAlbum({ params }: Props) {
  const album = await load((await params).slug);
  const owner = await optionalUser();
  const id = owner && await privateAlbumId(getDb(), owner, album.musicbrainzId);
  const signIn = "/sign-in?album=" + album.musicbrainzId;
  return <DiscoverFrame signedIn={!!owner} signIn={signIn}>
    <Link href="/discover/albums" prefetch={false} className="inline-flex items-center gap-2 font-semibold hover:underline">
      <ArrowLeft size={18} aria-hidden /> Albums
    </Link>
    <article className="mt-6 grid items-start gap-7 md:grid-cols-[36%_minmax(0,1fr)] md:gap-12">
      <div className="mx-auto w-full max-w-64 md:max-w-none">
        <AlbumCover key={album.artworkUrl} url={album.artworkUrl} title={album.title} />
      </div>
      <div className="min-w-0 wrap-anywhere">
        <h1 className="text-4xl font-extrabold tracking-tight lg:text-6xl">{album.title}</h1>
        <p className="mt-2 text-xl font-medium text-muted-foreground">{album.artist}
          {album.firstReleaseDate && <> · <time dateTime={album.firstReleaseDate}>{album.firstReleaseDate.slice(0, 4)}</time></>}
        </p>
        <a href={album.source.url} target="_blank" rel="noopener noreferrer"
          className="mt-4 inline-flex items-center gap-2 text-sm hover:underline">
          <BadgeCheck size={17} aria-hidden /> Verified with MusicBrainz <ArrowUpRight size={15} aria-hidden />
        </a>
        <div className="mt-6 flex flex-wrap items-center gap-5">
          <Button asChild>
            <Link prefetch={false} href={id ? "/albums/" + id : owner ? "/home" : signIn}>
              {id ? "Open in deeg" : owner ? "Search in deeg" : "Sign in to deeg"}
            </Link>
          </Button>
          <ShareLink label="Share album" url={canonical(albumPath(album))} />
        </div>
        <h2 className="mt-8 border-t pt-5 text-xl font-bold">Find a stream</h2>
        <div className="mt-2 flex flex-wrap gap-5">
          {listeningLinks(album).map(link => <a key={link.platform} href={link.url} target="_blank"
            rel="noopener noreferrer" className="inline-flex items-center gap-1 py-2 font-semibold hover:underline">
            {{ spotify: "Spotify", youtube: "YouTube", bandcamp: "Bandcamp" }[link.platform]}
            <ArrowUpRight size={16} aria-hidden />
          </a>)}
        </div>
        {album.credits && <CreditDetails {...album.credits} />}
      </div>
    </article>
  </DiscoverFrame>;
}
