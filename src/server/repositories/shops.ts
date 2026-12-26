import "server-only";
import { latestScanId, manualSearch, scanTime } from "./scan-time";
import { and, asc, count, countDistinct, desc, eq, max, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { libraryItems, scans, shopLinks, shops } from "../../db/schema/app";
import { albumShops, shopList } from "../../lib/shops";
import { AIError } from "../ai/errors";
import { digTimeline } from "./digs";
import { ownedBy } from "./ownership";

export const shopFields = {
  id: shops.id, name: shops.name, neighbourhood: shops.neighbourhood,
  city: shops.city, address: shops.address,
};

// Lock through the assignment so a concurrent closure cannot slip between check and write.
export async function activeShop(tx: NodePgDatabase, id: string) {
  const [shop] = await tx.select({ id: shops.id }).from(shops)
    .where(and(eq(shops.id, id), eq(shops.active, true))).for("share");
  return !!shop;
}

export function shopRepository(db: NodePgDatabase, owner: { id: string }) {
  const scope = ownedBy(owner);
  return {
    async list() {
      const latest = max(scanTime).mapWith(scans.scannedAt);
      const rows = await db.select({
        ...shopFields, slug: shops.slug, latest, country: shops.country,
        // Aggregate separately so a branch with multiple links never multiplies scans.
        contacts: sql`case when ${shops.verifiedAt} is null then '{}'::jsonb else
          jsonb_build_object('phone', ${shops.phone}, 'email', ${shops.email}) ||
          coalesce((select jsonb_object_agg(${shopLinks.platform}, ${shopLinks.url})
            from ${shopLinks} where ${shopLinks.shopId} = ${shops.id}), '{}'::jsonb) end`,
        discoveries: count(scans.id), wanted: countDistinct(libraryItems.albumId),
      }).from(shops)
        .leftJoin(scans, and(eq(scans.shopId, shops.id), scope.scans, eq(scans.status, "completed")))
        .leftJoin(libraryItems, and(scope.library, eq(libraryItems.albumId, scans.albumId), eq(libraryItems.status, "want")))
        .where(eq(shops.active, true)).groupBy(shops.id)
        .orderBy(sql`${latest} desc nulls last`, desc(latestScanId), asc(shops.name), asc(shops.address));
      return shopList.parse(rows.map(({ latest, ...shop }) => ({
        ...shop, lastScan: latest?.toISOString() ?? null,
      })));
    },
    async forAlbum(albumId: string) {
      // Count all scans in each visit before restricting the result to this album.
      const visits = sql`(
        ${digTimeline(owner)}
        select id, count(*) over (partition by visit)::int as dig_scans from timeline
      ) as visits`;
      const rows = await db.select({
        id: scans.id, scannedAt: scanTime, digScans: sql<number>`visits.dig_scans`,
        shop: { ...shopFields, slug: shops.slug, active: shops.active },
      }).from(scans)
        .innerJoin(visits, sql`visits.id = ${scans.id}`)
        .leftJoin(shops, eq(scans.shopId, shops.id))
        .where(and(scope.scans, eq(scans.status, "completed"), eq(scans.albumId, albumId)))
        .orderBy(desc(scanTime), desc(scans.id));
      const groups = Map.groupBy(rows, row => row.shop?.id);
      return albumShops.parse(Array.from(groups.values(), group => ({
        shop: group[0].shop,
        scans: group.map(({ id, scannedAt, digScans }) => ({ id, digScans, scannedAt: scannedAt?.toISOString() })),
      })));
    },
    async edit(id: string, shopId: string | null) {
      await db.transaction(async tx => {
        if (shopId && !await activeShop(tx, shopId)) throw new AIError("INVALID_INPUT");
        const updated = await tx.update(scans).set({ shopId })
          .where(and(scope.record(scans, id), eq(scans.status, "completed"), sql`not ${manualSearch}`));
        if (!updated.rowCount) throw new AIError("NOT_FOUND");
      });
    },
  };
}
