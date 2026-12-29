import "server-only";
import { normalize } from "../../lib/vocabulary-match.mts";
import { z } from "zod";
import { scanTime } from "./scan-time";
import { and, desc, inArray, eq, ne, or, isNotNull, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { fromOwnedRow } from "./metadata";
import { albums, libraryItems, scans, albumInsights as table } from "../../db/schema/app";
import { AIError } from "../ai/errors";
import { labelsFor, projection, scoringProfiles } from "./insight-scoring";
import { resolveChanges } from "./vocabulary";
import { tagFields, tagOption, type InsightEdit, insights, interpretation, type InsightContent, type Interpretation } from "../../lib/insights";
import { ownedBy } from "./ownership";

type Version = Pick<Interpretation, "provider" | "model" | "promptVersion">;
// Both detail and related queries resolve evidence within their existing owner scope.
// Filter unknown/retired MBIDs before limiting. Use the same tie-break across accounts.
const classification = sql<unknown>`jsonb_build_object(
    'community', array(
      select jsonb_build_object('id', t.id, 'label', t.vocabulary_label) from album_genres g
      join tags t on t.category='genres' and t.vocabulary_key=g.genre_id::text
      where g.album_id=album_insights.album_id and g.support>0 and t.active
        and t.provenance='musicbrainz'
      order by g.support desc,g.genre_id limit 5
    ),
    'legacy', (select jsonb_build_object('override', v.genre_override, 'keys',
        case when album_insights.personal is null then v.ai else v.personal end)
      from insight_vocabulary v
      where v.insight_id=album_insights.id and v.revision=album_insights.revision
        and v.version=(select version from vocabulary_versions
          order by string_to_array(version,'.')::int[] desc limit 1))
  )`;

const evidence = z.object({
  community: z.array(tagOption).max(5),
  legacy: z.object({ override: z.enum(["none", "cleared", "changed", "review"]), keys: projection }).nullish().catch(null),
});

function normalizedGenres(data: InsightContent) {
  return JSON.stringify([data.genres, data.subgenres].map(group =>
    [...new Set(group.map(normalize))].sort()));
}

function decode(row: typeof table.$inferSelect, classification: unknown) {
  const { summary, context, genres, subgenres, moods, instrumentation, characteristics,
    provider, model, promptVersion, createdAt, revision } = row;
  const original = insights.safeParse({ summary, context, genres, subgenres, moods, instrumentation, characteristics }).data;
  if (!original) return null;
  const active = row.personal === null ? original : insights.safeParse(row.personal).data;
  if (!active) return null;
  const info = evidence.safeParse(classification).data;
  const personal = row.personal !== null && (row.genreOverride ??
    (info?.legacy != null ? info.legacy.override !== "none" : normalizedGenres(active) !== normalizedGenres(original)));
  const community = personal ? undefined : info?.community;
  return {
    raw: active, mapped: info?.legacy?.keys, community, personal,
    meta: {
      original: row.personal === null ? null : original, revision,
      provider, model, promptVersion, createdAt: createdAt.toISOString(),
      aiClassification: community?.length ? { genres, subgenres } : undefined,
    },
  };
}

async function present(db: NodePgDatabase, profile: NonNullable<ReturnType<typeof decode>>) {
  const [selections] = await scoringProfiles(db, [profile]);
  const labels = labelsFor(selections);
  const { raw, community, personal, meta } = profile;
  const historical = tagFields.some(field => {
    if (community?.length && (field === "genres" || field === "subgenres")) return false;
    return JSON.stringify(raw[field].map(normalize)) !== JSON.stringify(labels[field].map(normalize));
  });
  return interpretation.parse({
    ...meta, label: "AI interpretation", summary: raw.summary, context: raw.context,
    ...labels, selections, genreSource: personal ? "personal" : community?.length ? "musicbrainz" : "ai",
    ...(historical && { savedTags: Object.fromEntries(tagFields.map(field => [field, raw[field]])) }),
  });
}

// Keep v1 explicitly readable alongside v2. No wildcard or
// cross-model fallback. The policy is server-owned, never supplied by a client.
export function insightRepository(db: NodePgDatabase, owner: { id: string },
  current: string, reviewed: readonly string[] = ["enrich_v1"]) {
  const scope = ownedBy(owner);
  function active(version: Version) {
    return and(scope.insights, eq(table.provider, version.provider),
      eq(table.model, version.model), inArray(table.promptVersion, [...new Set([current, ...reviewed])]));
  }
  const priority = [
    desc(isNotNull(table.personal)), desc(eq(table.promptVersion, current)),
    desc(table.createdAt), table.id,
  ];
  function selected(connection: NodePgDatabase, albumId: string, version: Version) {
    return connection.select({ insight: table, classification }).from(table)
      .where(and(active(version), eq(table.albumId, albumId))).orderBy(...priority).limit(1);
  }
  async function read(albumId: string, version: Version) {
    const [row] = await selected(db, albumId, version);
    if (!row) return null;
    const result = decode(row.insight, row.classification);
    // A corrupt saved row must never turn into a cache miss and a paid request.
    if (!result) throw new AIError("UNAVAILABLE");
    return { ...result, display: await present(db, result) };
  }
  return {
    read,
    async priorAlbums(currentId: string, version: Version) {
      // Aggregate repeat scans before joining to the unique library and insight rows.
      const history = db.select({
        albumId: scans.albumId,
        latest: sql`max(${scanTime})`.as("latest_scan"),
      }).from(scans).where(and(scope.scans, eq(scans.status, "completed")))
        .groupBy(scans.albumId).as("history");
      const rows = await db.selectDistinctOn([table.albumId], {
        album: albums, insight: table, classification,
        scannedAt: sql<string | null>`to_char(${history.latest} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
        savedAt: sql<string | null>`to_char(${libraryItems.savedAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      }).from(table).innerJoin(albums, eq(table.albumId, albums.id))
        .leftJoin(history, eq(history.albumId, albums.id))
        .leftJoin(libraryItems, and(scope.library, eq(libraryItems.albumId, albums.id)))
        .where(and(active(version), ne(table.albumId, currentId),
          or(isNotNull(history.albumId), isNotNull(libraryItems.id))))
        .orderBy(table.albumId, ...priority);
      return rows.flatMap((row) => {
        const profile = decode(row.insight, row.classification);
        const facts = fromOwnedRow(row.album, owner);
        if (!profile || !facts) return [];
        return [{
          albumId: facts.id, title: facts.title, artist: facts.artist, firstReleaseDate: facts.firstReleaseDate,
          artworkUrl: process.env.COVER_ART_ENABLED === "true" && row.album.artworkStatus === "available"
            ? row.album.artworkUrl : null,
          profile, scannedAt: row.scannedAt, savedAt: row.savedAt,
        }];
      });
    },
    async edit(albumId: string, version: Interpretation, edit: InsightEdit) {
      return db.transaction(async (tx) => {
        const repository = insightRepository(tx, owner, current, reviewed);
        const [row] = await selected(tx, albumId, version).for("update");
        if (!row || row.insight.revision !== edit.revision || row.insight.promptVersion !== version.promptVersion) return null;
        const saved = decode(row.insight, row.classification);
        if (!saved) throw new AIError("UNAVAILABLE");
        let personal: InsightContent | null = null;
        let genreOverride: boolean | null = null;
        if ("changes" in edit) {
          const changes = await resolveChanges(tx, edit.changes);
          const changedGenres = changes.genres !== undefined || changes.subgenres !== undefined;
          if (changedGenres && saved.community?.length) {
            changes.genres ??= saved.community.map(tag => tag.label);
            changes.subgenres ??= [];
          }
          genreOverride = saved.personal || changedGenres;
          // Merge into full stored fields, never a capped or community display.
          const { summary, context, genres, subgenres, moods, characteristics, instrumentation } = row.insight;
          const original = { summary, context, genres, subgenres, moods, characteristics, instrumentation };
          // decode already validated the stored object. Keep original spellings
          // and whitespace on untouched fields, including personal legacy data.
          personal = { ...((row.insight.personal ?? original) as InsightContent), ...changes };
        }
        const [updated] = await tx.update(table).set({ personal, genreOverride, revision: crypto.randomUUID() })
          .where(and(scope.insights, eq(table.id, row.insight.id), eq(table.revision, edit.revision)))
          .returning({ id: table.id });
        if (!updated) return null;
        // Restore may move selection from an edited historical row to the current prompt.
        return (await repository.read(albumId, version))?.display ?? null;
      });
    },
    async save(albumId: string, version: Version, data: InsightContent) {
      await db.insert(table).values({ userId: owner.id, albumId, ...version, ...data })
        .onConflictDoNothing({
          target: [table.userId, table.albumId, table.provider, table.model, table.promptVersion],
        });
      return (await read(albumId, version))?.display ?? null;
    },
  };
}
