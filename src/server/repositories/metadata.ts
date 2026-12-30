import "server-only";
import { manualSearch } from "./scan-time";
import { and, desc, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { ownedBy } from "./ownership";
import type { GenreEvidence } from "../metadata/genres";
import { albumSearchResults, albums, albumGenres, albumLinks, libraryItems, scans } from "../../db/schema/app";
import { albumDetails } from "../../lib/scans";
import { candidate, type Candidate } from "../metadata/contracts";
import { listeningLinks } from "../metadata/links";

function provenance(id: string) {
  return { source: "musicbrainz", entity: "release-group", url: "https://musicbrainz.org/release-group/" + id };
}

function album(row: typeof albums.$inferSelect) {
  const facts = candidate.parse({
    musicbrainzId: row.musicbrainzReleaseGroupId, title: row.title,
    artist: row.artistCredit, firstReleaseDate: row.firstReleaseDate,
  });
  return {
    ...facts, id: row.id, fetchedAt: row.fetchedAt, provenance: provenance(facts.musicbrainzId),
    links: listeningLinks(facts),
  };
}

// Only resolve a private destination for the current listener. Never cache this with public data.
export async function privateAlbumId(db: NodePgDatabase, owner: { id: string }, group: string) {
  const scope = ownedBy(owner);
  const [record] = await db.select({ id: albums.id }).from(albums).where(and(
    eq(albums.musicbrainzReleaseGroupId, group),
    sql`(exists (select 1 from ${libraryItems} where ${scope.library} and ${libraryItems.albumId} = ${albums.id})
      or exists (select 1 from ${scans} where ${scope.scans} and ${scans.albumId} = ${albums.id}
        and ${scans.status} = 'completed'))`,
  ));
  return record?.id;
}

export async function confirmedAlbum(db: NodePgDatabase, owner: { id: string }, albumId: string) {
  const scope = ownedBy(owner);
  // Prefer a photo scan so its existing hosted allowance covers same-day insights.
  const [record] = await db.select({
    scanId: scans.id, manualSearch, libraryItemId: libraryItems.id, savedAt: libraryItems.savedAt, libraryStatus: libraryItems.status, row: albums,
  }).from(albums)
    .leftJoin(scans, and(eq(scans.albumId, albums.id), scope.scans, eq(scans.status, "completed")))
    .leftJoin(libraryItems, and(eq(libraryItems.albumId, albums.id), scope.library))
    .where(and(eq(albums.id, albumId), sql`(${scans.id} is not null or ${libraryItems.id} is not null)`))
    .orderBy(manualSearch, desc(scans.scannedAt), desc(scans.id)).limit(1);
  if (!record) return null;
  const verified = fromOwnedRow(record.row, owner);
  return verified && { scanId: record.scanId, manualSearch: record.manualSearch, libraryItemId: record.libraryItemId, savedAt: record.savedAt, libraryStatus: record.libraryStatus, album: verified };
}

export function fromOwnedRow(row: typeof albums.$inferSelect, owner: { id: string }) {
  if (!row.provisionalOwner) return fromVerifiedRow(row);
  if (row.provisionalOwner !== owner.id || row.musicbrainzReleaseGroupId || !row.verifyAfter) return null;
  const details = albumDetails.parse({ artist: row.artistCredit, title: row.title,
    year: row.firstReleaseDate ? Number(row.firstReleaseDate) : null });
  return { id: row.id, artist: details.artist, title: details.title, firstReleaseDate: row.firstReleaseDate,
    musicbrainzId: null, provenance: null, updatedAt: row.updatedAt, links: listeningLinks(details), fetchedAt: row.fetchedAt };
}

export function verifiedSource(group: string, value: unknown) {
  const expected = provenance(group);
  const source = value as Partial<typeof expected> | null;
  if (source?.source !== expected.source || source.entity !== expected.entity || source.url !== expected.url) return null;
  return expected;
}

export function fromVerifiedRow(row: typeof albums.$inferSelect) {
  if (!row.musicbrainzReleaseGroupId || row.provisionalOwner) return null;
  if (!verifiedSource(row.musicbrainzReleaseGroupId, row.provenance)) return null;
  return album(row);
}

export function metadataRepository(db: NodePgDatabase) {
  return {
    async findSearch(searchKey: string) {
      const [row] = await db.select().from(albumSearchResults)
        .where(eq(albumSearchResults.searchKey, searchKey));
      return row;
    },
    async saveSearch(searchKey: string, results: Candidate[], fetchedAt: Date) {
      await db.insert(albumSearchResults).values({ searchKey, results, fetchedAt })
        .onConflictDoUpdate({
          target: albumSearchResults.searchKey,
          set: { results, fetchedAt },
          setWhere: sql`${albumSearchResults.fetchedAt} <= excluded.fetched_at`,
        });
    },
    async find(id: string) {
      const [row] = await db.select().from(albums).where(eq(albums.musicbrainzReleaseGroupId, id));
      return row ? fromVerifiedRow(row) : null;
    },
    async save(group: Candidate & { artists?: { id: string; name: string }[]; genres?: GenreEvidence }, fetchedAt: Date) {
      const { genres } = group;
      const values = {
        ...(genres && { genresFetchedAt: fetchedAt }),
        title: group.title, artistCredit: group.artist, firstReleaseDate: group.firstReleaseDate,
        metadata: group.artists ? { artists: group.artists } : {}, provenance: provenance(group.musicbrainzId), fetchedAt,
      };
      return db.transaction(async (tx) => {
        const [row] = await tx.insert(albums).values({
          ...values, musicbrainzReleaseGroupId: group.musicbrainzId,
        }).onConflictDoUpdate({
          target: albums.musicbrainzReleaseGroupId, set: { ...values, metadata: group.artists ? sql`${albums.metadata} || excluded.metadata` : albums.metadata },
          setWhere: sql`${albums.fetchedAt} <= ${fetchedAt.toISOString()}::timestamptz`,
        }).returning();
        if (!row) {
          const [latest] = await tx.select().from(albums).where(eq(albums.musicbrainzReleaseGroupId, group.musicbrainzId));
          return album(latest);
        }
        // The album upsert locks this release group and rejects stale refreshes.
        if (genres) {
          await tx.delete(albumGenres).where(eq(albumGenres.albumId, row.id));
          if (genres.length) await tx.insert(albumGenres).values(genres.map(({ id, count }) => ({
            albumId: row.id, genreId: id, support: count, fetchedAt,
          })));
        }
        const result = album(row);
        await tx.insert(albumLinks).values(result.links.map((link) => ({ ...link, albumId: row.id })))
          .onConflictDoUpdate({
            target: [albumLinks.albumId, albumLinks.platform],
            set: { url: sql`excluded.url`, source: "generated", linkType: "search" },
            setWhere: eq(albumLinks.linkType, "search"),
          });
        return result;
      });
    },
  };
}
