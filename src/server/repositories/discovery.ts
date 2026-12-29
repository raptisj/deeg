import "server-only";
import { visibleShop } from "./shop-visibility";
import { randomUUID } from "node:crypto";
import { latestScanId, manualSearch, scanTime } from "./scan-time";
import {
  and,
  count,
  desc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  max,
  sql,
} from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  aiUsage,
  albums,
  libraryItems,
  scans,
  shops,
} from "../../db/schema/app";
import {
  discoveryPage,
  type Collection,
  type DiscoveryQuery,
  type LibraryStatus,
} from "../../lib/discovery";
import { AIError } from "../ai/errors";
import { shopFields } from "./shops";
import { fromVerifiedRow } from "./metadata";
import { catalogueResults, type CatalogueAlbum } from "../../lib/catalogue";
import { ownedBy } from "./ownership";

export function discoveryRepository(db: NodePgDatabase, owner: { id: string }) {
  const scope = ownedBy(owner);
  return {
    async catalogue(input: { q: string } | { ids: string[] }) {
      const rows = await db.select({
        album: albums, libraryItemId: libraryItems.id, status: libraryItems.status,
      }).from(albums)
        .leftJoin(libraryItems, and(scope.library, eq(libraryItems.albumId, albums.id)))
        .where(and(isNull(albums.provisionalOwner), "ids" in input
          ? inArray(albums.musicbrainzReleaseGroupId, input.ids)
          : sql`strpos(lower(${albums.artistCredit} || ' ' || ${albums.title}), lower(${input.q})) > 0`))
        .orderBy(albums.artistCredit, albums.title, albums.musicbrainzReleaseGroupId)
        .limit(20);
      return catalogueResults.parse(rows.flatMap(({ album, libraryItemId, status }) => {
        const verified = fromVerifiedRow(album);
        if (!verified) return [];
        const { id, artist, title, firstReleaseDate, musicbrainzId } = verified;
        return [{ albumId: id, artist, title, firstReleaseDate, musicbrainzId, libraryItemId, status }];
      }));
    },

    async recordSearch(album: CatalogueAlbum, verificationId: string) {
      const { albumId, musicbrainzId, artist, title, firstReleaseDate } = album;
      await db.insert(scans).values({
        userId: owner.id, albumId, status: "completed", scannedAt: sql`now()`,
        idempotencyKey: "catalogue:" + verificationId + ":" + musicbrainzId,
        candidates: {
          source: "catalogue", revision: randomUUID(),
          selected: { musicbrainzId, artist, title, firstReleaseDate },
        },
      }).onConflictDoNothing({ target: [scans.userId, scans.idempotencyKey] });
    },

    async list(
      collection: Collection,
      { limit, cursor, q, status, total }: DiscoveryQuery,
      shopId?: string,
    ) {
      const history = collection === "scans";
      const table = history ? scans : libraryItems;
      const time = history ? scanTime : libraryItems.savedAt;
      // Preserve PostgreSQL microseconds so a page boundary cannot skip a save.
      const timestamp = sql<string>`to_char(${time} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;
      // Choose one scan per wanted album before applying the outer page cursor.
      const latestWanted =
        shopId && status === "want"
          ? db
              .selectDistinctOn([scans.albumId], { id: scans.id })
              .from(scans)
              .innerJoin(
                libraryItems,
                and(
                  scope.library,
                  eq(libraryItems.albumId, scans.albumId),
                  eq(libraryItems.status, "want"),
                ),
              )
              .where(
                and(
                  scope.scans,
                  eq(scans.shopId, shopId),
                  eq(scans.status, "completed"),
                ),
              )
              .orderBy(scans.albumId, desc(scanTime), desc(scans.id))
          : undefined;
      const matches = and(
        shopId ? inArray(scans.shopId, db.select({ id: shops.id }).from(shops)
          .where(and(eq(shops.id, shopId), visibleShop(owner)))) : undefined,
        latestWanted ? inArray(scans.id, latestWanted) : undefined,
        scope[collection],
        history ? eq(scans.status, "completed") : undefined,
        !history && status ? eq(libraryItems.status, status) : undefined,
        q
          ? sql`strpos(lower(${albums.artistCredit} || ' ' || ${albums.title}), lower(${q})) > 0`
          : undefined,
      );
      const selection = db
        .select({
          id: table.id,
          albumId: albums.id,
          title: albums.title,
          artist: albums.artistCredit,
          artworkUrl:
            process.env.COVER_ART_ENABLED === "true"
              ? sql<
                  string | null
                >`case when ${albums.artworkStatus} = 'available' then ${albums.artworkUrl} end`
              : sql<null>`null`,
          ...(history ? { shop: shopFields, manualSearch } : { status: libraryItems.status }),
          firstReleaseDate: albums.firstReleaseDate,
          timestamp,
        })
        .from(table)
        .innerJoin(albums, eq(table.albumId, albums.id));
      const rows = await (
        history
          ? selection.leftJoin(shops, and(eq(scans.shopId, shops.id), visibleShop(owner)))
          : selection
      )
        .where(
          and(
            matches,
            cursor
              ? sql`(${time}, ${table.id}) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(time), desc(table.id))
        .limit(limit + 1);
      const last = rows[limit - 1];
      // Count only on the first request. Short lists already have an exact total.
      const size =
        total && !cursor
          ? rows.length <= limit
            ? rows.length
            : (
                await db
                  .select({ value: count() })
                  .from(table)
                  .innerJoin(albums, eq(table.albumId, albums.id))
                  .where(matches)
              )[0].value
          : undefined;
      const page = rows.slice(0, limit);
      // Fetch branches for the visible albums together, without multiplying paginated rows.
      const branches =
        !history && page.length
          ? await db
              .select({
                albumId: scans.albumId,
                shop: shopFields,
              })
              .from(scans)
              .innerJoin(shops, and(eq(scans.shopId, shops.id), visibleShop(owner)))
              .where(
                and(
                  scope.scans,
                  eq(scans.status, "completed"),
                  inArray(
                    scans.albumId,
                    page.map((row) => row.albumId),
                  ),
                ),
              )
              .groupBy(scans.albumId, shops.id)
              .orderBy(desc(max(scanTime)), desc(latestScanId))
          : [];
      const byAlbum = Map.groupBy(branches, (row) => row.albumId);
      return discoveryPage.parse({
        total: size,
        items: page.map((row) => {
          const matches = byAlbum.get(row.albumId);
          return matches
            ? { ...row, shop: matches[0].shop, otherShops: matches.length - 1 }
            : row;
        }),
        nextCursor: rows.length > limit ? last.timestamp + "~" + last.id : null,
      });
    },

    async save(albumId: string, status: LibraryStatus = "want", musicbrainzId?: string) {
      return db.transaction(async (tx) => {
        const match = and(scope.library, eq(libraryItems.albumId, albumId));
        const [existing] = await tx.select().from(libraryItems).where(match);
        if (existing) return { row: existing, created: false };
        if (musicbrainzId) {
          // Manual saves authorize only the verified catalogue pair, never a private scan.
          const [album] = await tx.select().from(albums)
            .where(and(eq(albums.id, albumId), eq(albums.musicbrainzReleaseGroupId, musicbrainzId)))
            .for("share");
          if (!album || !fromVerifiedRow(album)) throw new AIError("NOT_FOUND");
        } else {
          const [confirmed] = await tx
            .select({ id: scans.id })
            .from(scans)
            .where(
              and(
                scope.scans,
                eq(scans.albumId, albumId),
                eq(scans.status, "completed"),
              ),
            )
            .limit(1)
            .for("key share");
          if (!confirmed) throw new AIError("NOT_FOUND");
        }
        const [inserted] = await tx
          .insert(libraryItems)
          .values({ albumId, status, userId: owner.id })
          .onConflictDoNothing()
          .returning();
        if (inserted) return { row: inserted, created: true };
        const [saved] = await tx.select().from(libraryItems).where(match);
        if (!saved) throw new AIError("NOT_FOUND");
        return { row: saved, created: false };
      });
    },

    async removeScan(id: string) {
      await db.transaction(async (tx) => {
        const match = and(
          scope.record(scans, id),
          eq(scans.status, "completed"),
        );
        // Serialize against usage reservations and library additions on this scan.
        const [record] = await tx
          .select({ id: scans.id })
          .from(scans)
          .where(match)
          .for("update");
        if (!record) throw new AIError("NOT_FOUND");
        const usage = and(eq(aiUsage.userId, owner.id), eq(aiUsage.scanId, id));
        // Give each hosted UTC day an unrelated quota ID. BYOK rows only need detaching.
        await tx.execute(sql`
          with days as materialized (
            select (created_at at time zone 'UTC')::date as day, gen_random_uuid() as quota_id
            from ${aiUsage} where ${usage} and billing_mode = 'hosted' group by 1
          )
          update ${aiUsage} set scan_id = null, detached_quota_id = case when billing_mode = 'hosted'
            then (select quota_id from days where day = (created_at at time zone 'UTC')::date) end
          where ${usage}
        `);
        await tx.delete(scans).where(match);
      });
    },

    async updateStatus(id: string, status: LibraryStatus) {
      const [row] = await db
        .update(libraryItems)
        .set({ status })
        .where(scope.record(libraryItems, id))
        .returning({
          ...getTableColumns(libraryItems),
          previous: sql<LibraryStatus>`old.status`,
        });
      if (!row) throw new AIError("NOT_FOUND");
      return row;
    },

    async removeLibraryItem(id: string) {
      const result = await db
        .delete(libraryItems)
        .where(scope.record(libraryItems, id));
      if (!result.rowCount) throw new AIError("NOT_FOUND");
    },
  };
}
