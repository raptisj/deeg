import "server-only";
import { eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums, albumLinks } from "../../db/schema/app";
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

export function metadataRepository(db: NodePgDatabase) {
  return {
    async find(id: string) {
      const [row] = await db.select().from(albums).where(eq(albums.musicbrainzReleaseGroupId, id));
      if (!row) return null;
      const expected = provenance(id);
      const source = row.provenance as Partial<typeof expected> | null;
      if (source?.source !== expected.source || source.entity !== expected.entity || source.url !== expected.url) return null;
      return album(row);
    },
    async save(group: Candidate, fetchedAt: Date) {
      const values = {
        title: group.title, artistCredit: group.artist, firstReleaseDate: group.firstReleaseDate,
        metadata: {}, provenance: provenance(group.musicbrainzId), fetchedAt,
      };
      return db.transaction(async (tx) => {
        const [row] = await tx.insert(albums).values({
          ...values, musicbrainzReleaseGroupId: group.musicbrainzId,
        }).onConflictDoUpdate({
          target: albums.musicbrainzReleaseGroupId, set: values,
          setWhere: sql`${albums.fetchedAt} <= ${fetchedAt.toISOString()}::timestamptz`,
        }).returning();
        if (!row) {
          const [latest] = await tx.select().from(albums).where(eq(albums.musicbrainzReleaseGroupId, group.musicbrainzId));
          return album(latest);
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
