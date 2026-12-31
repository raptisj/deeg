import { relatedResponse } from "../../lib/related";
import { compare, prepare, type Profile } from "./score";

// Keep the existing cutoff when removing the release decade bonus.
export const cutoff = 33;

type Prior = Profile & {
  albumId: string;
  title: string;
  artworkUrl?: string | null;
  scannedAt: string | null;
  savedAt: string | null;
};

export function rank(
  current: Profile & { albumId: string },
  candidates: Prior[],
) {
  const target = prepare(current);
  const best: {
    item: Prior;
    match: ReturnType<typeof compare>;
    recent: string;
  }[] = [];
  for (const item of candidates) {
    if (item.albumId === current.albumId) continue;
    const match = compare(target, prepare(item));
    if (!match.enoughEvidence || match.score < cutoff) continue;
    // The repository returns one row per album and fixed-precision UTC timestamps.
    const recent = [item.savedAt ?? "", item.scannedAt ?? ""].sort()[1];
    best.push({ item, match, recent });
    best.sort((a, b) => {
      const byScore = b.match.score - a.match.score;
      if (byScore) return byScore;
      if (a.recent < b.recent) return 1;
      if (a.recent > b.recent) return -1;
      return a.item.albumId.localeCompare(b.item.albumId, "en");
    });
    if (best.length > 3) best.pop();
  }
  return relatedResponse.parse({
    items: best.map(({ item, match }) => ({
      albumId: item.albumId,
      title: item.title,
      artist: item.artist,
      artworkUrl: item.artworkUrl,
      scannedAt: item.scannedAt,
      savedAt: item.savedAt,
      sharedTags: match.sharedTags,
      decade: null, // Preserve the response shape for older clients.
      sameCredit: match.sameCredit,
    })),
  });
}
