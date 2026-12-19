import "server-only";
import { and, eq, inArray, lt, or, isNull, ne } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums } from "../../db/schema/app";
import { checkCover, coverUrl } from "../metadata/cover-art";

const freshFor = 24 * 60 * 60 * 1000;
const pending = new Map<string, Promise<string | null>>();

async function resolveCover(db: NodePgDatabase, group: string, probe: typeof checkCover) {
  const canonical = coverUrl(group);
  const match = eq(albums.musicbrainzReleaseGroupId, group);
  const [row] = await db.select({
    url: albums.artworkUrl, status: albums.artworkStatus, checked: albums.artworkCheckedAt,
  }).from(albums).where(match);
  if (!row || row.status === "suppressed") return null;
  if (row.checked && Date.now() - row.checked.getTime() < freshFor) {
    return row.status === "available" && row.url === canonical ? row.url : null;
  }

  const started = new Date();
  const status = await probe(group);
  if (!status) return null;
  const url = status === "available" ? canonical : null;
  const [saved] = await db.update(albums).set({
    artworkSource: "cover-art-archive", artworkStatus: status, artworkUrl: url, artworkCheckedAt: started,
  }).where(and(match, ne(albums.artworkStatus, "suppressed"),
    or(isNull(albums.artworkCheckedAt), lt(albums.artworkCheckedAt, started))))
    .returning({ url: albums.artworkUrl });
  return saved?.url ?? null;
}

// Shared catalog data only. Call after the page has authorized the verified album.
export async function albumArtwork(db: NodePgDatabase, group: string, probe = checkCover) {
  if (process.env.COVER_ART_ENABLED !== "true") return null;
  const existing = pending.get(group);
  if (existing) return existing;
  const task = resolveCover(db, group, probe).catch(() => null).finally(() => pending.delete(group));
  pending.set(group, task);
  return task;
}

/** Preview only server-provided MusicBrainz candidates; never probe the archive here. */
export async function candidateArtwork(db: NodePgDatabase, candidates: ReadonlyArray<{ musicbrainzId: string }>) {
  if (process.env.COVER_ART_ENABLED !== "true" || !candidates.length) return undefined;
  try {
    const groups = [...new Set(candidates.map(({ musicbrainzId }) => musicbrainzId))];
    const suppressed = new Set((await db.select({ group: albums.musicbrainzReleaseGroupId }).from(albums)
      .where(and(inArray(albums.musicbrainzReleaseGroupId, groups), eq(albums.artworkStatus, "suppressed"))))
      .map(({ group }) => group));
    return Object.fromEntries(groups.filter((group) => !suppressed.has(group)).map((group) => [group, coverUrl(group)]));
  } catch {
    // A catalog lookup failure must not block scan confirmation or search.
    return undefined;
  }
}
