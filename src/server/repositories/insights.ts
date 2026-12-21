import "server-only";
import { scanTime } from "./scan-time";
import { and, eq, ne, or, isNotNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { fromVerifiedRow } from "./metadata";
import { albums, libraryItems, scans, albumInsights as table } from "../../db/schema/app";
import { insights, interpretation, suggestions, type InsightContent, type Interpretation } from "../../lib/insights";
import { ownedBy } from "./ownership";

type Version = Pick<Interpretation, "provider" | "model" | "promptVersion">;
// Project the selected set of shared IDs into ordered labels in the same query.
const canonical = sql<unknown>`(
  select jsonb_object_agg(field, names) from (
    select it.field, jsonb_agg(t.name order by it.position) as names
    from insight_tags it join tags t on t.id = it.tag_id
    where it.insight_id = album_insights.id
      and it.source = case when album_insights.personal is null then 'ai'::tag_source else 'personal'::tag_source end
    group by it.field
  ) grouped
)`;

function decode(row: typeof table.$inferSelect, labels: unknown) {
  const { summary, context, genres, subgenres, moods, instrumentation, characteristics,
    provider, model, promptVersion, createdAt, revision } = row;
  const original = insights.safeParse({ summary, context, genres, subgenres, moods, instrumentation, characteristics }).data;
  if (!original) return null;
  const active = row.personal === null ? original : insights.safeParse(row.personal).data;
  if (!active) return null;
  return interpretation.safeParse({
    label: "AI interpretation", summary: active.summary, context: active.context,
    genres: [], subgenres: [], moods: [], instrumentation: [], characteristics: [],
    ...(labels && typeof labels === "object" ? labels : {}),
    original: row.personal === null ? null : original, revision,
    provider, model, promptVersion, createdAt: createdAt.toISOString(),
  }).data ?? null;
}

export async function tagSuggestions(db: NodePgDatabase, owner: { id: string }) {
  // A dictionary entry alone never makes a free-form private tag discoverable.
  const result = await db.execute(sql`
    select distinct t.category, t.name from tags t
    join (
      select tag_id from tag_aliases
      union
      select it.tag_id from insight_tags it join album_insights i on i.id = it.insight_id
      where i.user_id = ${owner.id} and (
        exists (select 1 from scans s where s.user_id=i.user_id and s.album_id=i.album_id and s.status='completed')
        or exists (select 1 from library_items b where b.user_id=i.user_id and b.album_id=i.album_id)
      )
    ) visible on visible.tag_id=t.id
    order by t.category, t.name limit 1000
  `);
  return suggestions.parse(result.rows);
}

export function insightRepository(db: NodePgDatabase, owner: { id: string }) {
  const scope = ownedBy(owner);
  function active(version: Version) {
    return and(scope.insights, eq(table.provider, version.provider),
      eq(table.model, version.model), eq(table.promptVersion, version.promptVersion));
  }
  return {
    async priorAlbums(currentId: string, version: Version) {
      // Aggregate repeat scans before joining to the unique library and insight rows.
      const history = db.select({
        albumId: scans.albumId,
        latest: sql`max(${scanTime})`.as("latest_scan"),
      }).from(scans).where(and(scope.scans, eq(scans.status, "completed")))
        .groupBy(scans.albumId).as("history");
      const rows = await db.select({
        album: albums, insight: table, canonical,
        scannedAt: sql<string | null>`to_char(${history.latest} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        savedAt: sql<string | null>`to_char(${libraryItems.savedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      }).from(table).innerJoin(albums, eq(table.albumId, albums.id))
        .leftJoin(history, eq(history.albumId, albums.id))
        .leftJoin(libraryItems, and(scope.library, eq(libraryItems.albumId, albums.id)))
        .where(and(active(version), ne(table.albumId, currentId),
          or(isNotNull(history.albumId), isNotNull(libraryItems.id))));
      return rows.flatMap((row) => {
        const insights = decode(row.insight, row.canonical);
        const facts = fromVerifiedRow(row.album);
        if (!insights || !facts) return [];
        return [{
          albumId: facts.id, title: facts.title, artist: facts.artist, firstReleaseDate: facts.firstReleaseDate,
          insights, scannedAt: row.scannedAt, savedAt: row.savedAt,
        }];
      });
    },
    async read(albumId: string, version: Version) {
      const [row] = await db.select({ insight: table, canonical }).from(table).where(and(
        active(version), eq(table.albumId, albumId),
      ));
      return row ? decode(row.insight, row.canonical) : null;
    },
    async edit(albumId: string, version: Version, revision: string, personal: InsightContent | null) {
      return db.transaction(async (tx) => {
        const [updated] = await tx.update(table).set({ personal, revision: crypto.randomUUID() })
          .where(and(active(version), eq(table.albumId, albumId), eq(table.revision, revision)))
          .returning({ id: table.id });
        if (!updated) return null;
        return insightRepository(tx, owner).read(albumId, version);
      });
    },
    async save(albumId: string, version: Version, data: InsightContent) {
      await db.insert(table).values({ userId: owner.id, albumId, ...version, ...data })
        .onConflictDoUpdate({
          target: [table.userId, table.albumId, table.provider, table.model, table.promptVersion],
          set: { ...data, createdAt: new Date(), personal: null, revision: crypto.randomUUID() },
        });
      return this.read(albumId, version);
    },
  };
}
