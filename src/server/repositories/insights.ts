import "server-only";
import { and, eq, ne, or, isNotNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { fromVerifiedRow } from "./metadata";
import { albums, bookmarks, scans, albumInsights as table } from "../../db/schema/app";
import { interpretation, type Interpretation } from "../../lib/insights";
import { ownedBy } from "./ownership";

type Version = Pick<Interpretation, "provider" | "model" | "promptVersion">;
type Content = Omit<Interpretation, keyof Version | "label" | "createdAt">;

function decode(row: typeof table.$inferSelect) {
  const { summary, context, genres, subgenres, moods, instrumentation, characteristics,
    provider, model, promptVersion, createdAt } = row;
  return interpretation.safeParse({
    label: "AI interpretation", summary, context, genres, subgenres, moods, instrumentation,
    characteristics, provider, model, promptVersion, createdAt: createdAt.toISOString(),
  }).data ?? null;
}

export function insightRepository(db: NodePgDatabase, owner: { id: string }) {
  const scope = ownedBy(owner);
  function active(version: Version) {
    return and(scope.insights, eq(table.provider, version.provider),
      eq(table.model, version.model), eq(table.promptVersion, version.promptVersion));
  }
  return {
    async priorAlbums(currentId: string, version: Version) {
      // Aggregate repeat scans before joining to the unique bookmark and insight rows.
      const history = db.select({
        albumId: scans.albumId,
        latest: sql`max(${scans.scannedAt})`.as("latest_scan"),
      }).from(scans).where(and(scope.scans, eq(scans.status, "completed")))
        .groupBy(scans.albumId).as("history");
      const rows = await db.select({
        album: albums, insight: table,
        scannedAt: sql<string | null>`to_char(${history.latest} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        savedAt: sql<string | null>`to_char(${bookmarks.savedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      }).from(table).innerJoin(albums, eq(table.albumId, albums.id))
        .leftJoin(history, eq(history.albumId, albums.id))
        .leftJoin(bookmarks, and(scope.bookmarks, eq(bookmarks.albumId, albums.id)))
        .where(and(active(version), ne(table.albumId, currentId),
          or(isNotNull(history.albumId), isNotNull(bookmarks.id))));
      return rows.flatMap((row) => {
        const insights = decode(row.insight);
        const facts = fromVerifiedRow(row.album);
        if (!insights || !facts) return [];
        return [{
          albumId: facts.id, title: facts.title, artist: facts.artist, firstReleaseDate: facts.firstReleaseDate,
          insights, scannedAt: row.scannedAt, savedAt: row.savedAt,
        }];
      });
    },
    async read(albumId: string, version: Version) {
      const [row] = await db.select().from(table).where(and(
        active(version), eq(table.albumId, albumId),
      ));
      return row ? decode(row) : null;
    },
    async save(albumId: string, version: Version, data: Content) {
      const [row] = await db.insert(table).values({ userId: owner.id, albumId, ...version, ...data })
        .onConflictDoUpdate({
          target: [table.userId, table.albumId, table.provider, table.model, table.promptVersion],
          set: { ...data, createdAt: new Date() },
        }).returning();
      return decode(row);
    },
  };
}
