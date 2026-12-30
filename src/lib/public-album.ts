import { mbid, type Candidate } from "./metadata";

// The release group is stable across users, spelling corrections and editions.
export function albumSlug(album: Pick<Candidate, "artist" | "title" | "musicbrainzId">) {
  const name = (album.artist + " " + album.title).normalize("NFKD").toLowerCase()
    .replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").slice(0, 100).replace(/^-|-$/g, "");
  return (name || "album") + "-" + album.musicbrainzId;
}

export function albumGroup(slug: string) {
  if (slug.length > 137 || !/^(?:[a-z0-9]+-)*[a-z0-9]+$/i.test(slug)) return;
  if (slug.length > 36 && slug.at(-37) !== "-") return;
  return mbid.safeParse(slug.slice(-36)).data;
}

export function albumPath(album: Parameters<typeof albumSlug>[0]) {
  return "/discover/albums/" + albumSlug(album);
}
