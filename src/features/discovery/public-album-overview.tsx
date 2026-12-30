import { AudioLines } from "lucide-react";
import type { Projection } from "@/lib/credits";
import type { Candidate } from "@/lib/metadata";
import { InsightTag } from "./insight-tag";

type PublicAlbum = Candidate & {
  source: { url: string };
  genres: string[];
  credits: { details: Projection } | null;
};

function Tags({ label, tags }: { label: string; tags: string[] }) {
  if (!tags.length) return null;
  return <div>
    <dt className="mb-1.5 font-semibold">{label}</dt>
    <dd className="flex flex-wrap gap-2">
      {tags.map(tag => <InsightTag key={tag} tag={tag} />)}
    </dd>
  </div>;
}

export function PublicAlbumOverview({ album }: { album: PublicAlbum }) {
  const edition = album.credits?.details;
  const tracks = edition?.tracks ?? [];
  const credits = [...(edition?.credits ?? []), ...tracks.flatMap(track => track.credits)];
  const instruments = [...new Set(credits.flatMap(c => c.instrument ? [c.instrument] : []))].slice(0, 5);
  const year = album.firstReleaseDate?.slice(0, 4);
  if (!year && !tracks.length && !album.genres.length) return null;
  return <section className="mt-6 border-t pt-3" aria-labelledby="overview-heading">
    <h2 id="overview-heading" className="mb-2 flex min-h-11 items-center gap-2 text-xl font-bold">
      <AudioLines className="text-accent" aria-hidden /> About this album
    </h2>
    {(year || tracks.length > 0) && <p className="text-lg leading-snug">
      {year && <><em>{album.title}</em> by {album.artist} was first released in {year}. </>}
      {tracks.length === 1 && <>The MusicBrainz reference edition lists one track, “{tracks[0].title}”.</>}
      {tracks.length > 1 && <>The {tracks.length}-track MusicBrainz reference edition opens with “{tracks[0].title}”
        and closes with “{tracks.at(-1)?.title}”.</>}
    </p>}
    {(album.genres.length > 0 || instruments.length > 0) && <dl className="mt-4 space-y-4">
      <Tags label="Genre" tags={album.genres} />
      <Tags label="Credited instruments" tags={instruments} />
    </dl>}
    {album.genres.length > 0 && <p className="mt-3 text-sm text-muted-foreground">
      Genres from <a href={album.source.url} className="underline" target="_blank" rel="noopener noreferrer">
        MusicBrainz community
      </a>{" · "}
      <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" className="underline"
        target="_blank" rel="noopener noreferrer">CC BY-NC-SA 3.0</a>
    </p>}
  </section>;
}
