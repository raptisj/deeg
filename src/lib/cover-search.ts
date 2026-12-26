import type { Candidate } from "./metadata";

type Hint = { artist: string; title: string; year?: number | null };

// Only split explicit guest credits. "and" and "&" can be part of a band's name.
export function broaderQueries({ artist, title }: Hint) {
  const [lead, guest] = artist.split(/\s+(?:feat\.?|featuring|with)\s+/i);
  const queries: ({ artist: string; title: string } | { q: string })[] = [];
  if (guest?.trim() && lead.trim() && !/^(?:various artists|various|v\/a)$/i.test(lead.trim())) {
    queries.push({ artist: lead.trim(), title });
  }
  queries.push({ q: title });
  return queries;
}

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function rankCoverMatches(hint: Hint, candidates: Candidate[]) {
  const title = normalize(hint.title);
  const artists = new Set(normalize(hint.artist).split(" ").filter(Boolean));
  function score(item: Candidate) {
    const words = new Set(normalize(item.artist).split(" ").filter(Boolean));
    const overlap = [...words].filter(word => artists.has(word)).length;
    const year = item.firstReleaseDate?.slice(0, 4);
    return (title && normalize(item.title) === title ? 4 : 0)
      + 2 * overlap / Math.max(1, words.size + artists.size)
      + (year && hint.year ? (String(hint.year) === year ? 0.5 : -0.5) : 0);
  }
  return [...new Map(candidates.map(item => [item.musicbrainzId, item])).values()]
    .sort((a, b) => score(b) - score(a));
}
