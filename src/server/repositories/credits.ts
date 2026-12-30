import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, lte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums, snapshots, albumCredits, albumWorks } from "../../db/schema/app";
import { projection, type Projection, type CreditView } from "../../lib/credits";

const hour = 3600000;
const version = 1;

export function creditRepository(db: NodePgDatabase, albumId: string, groupId: string) {
  const match = and(eq(snapshots.albumId, albumId), eq(snapshots.groupId, groupId));
  return {
    read: () => readCredits(db, albumId, groupId),
    async claim() {
      const generation = randomUUID();
      const fields = { generation, attemptedAt: new Date(), status: "pending", retryAt: new Date(Date.now() + 60000) };
      const [row] = await db.insert(snapshots).values({ ...fields, albumId, groupId, version })
        .onConflictDoUpdate({ target: snapshots.albumId, set: {
            ...fields,
            // A failed retry must not make a disputed release visible again.
            status: sql`case when ${snapshots.status} = 'ambiguous' then 'ambiguous' else 'pending' end`,
          },
          setWhere: and(match, lte(snapshots.retryAt, new Date())) })
        .returning({ generation: snapshots.generation, failures: snapshots.failures });
      return row;
    },
    async finish(generation: string, result: Projection | "empty" | "ambiguous" | "failed", failures: number) {
      const condition = and(match, eq(snapshots.generation, generation), sql`${snapshots.status} in ('pending','ambiguous')`);
      if (result === "failed" || result === "ambiguous") {
        const delay = result === "ambiguous" ? 168 * hour
          : Math.min(128 * hour, 5 * 60000 * 2 ** Math.min(failures, 11));
        await db.update(snapshots).set({
          status: sql`case when ${snapshots.status} = 'ambiguous' then 'ambiguous' else ${result} end`,
          generation: randomUUID(), failures: failures + 1,
          retryAt: new Date(Date.now() + delay) }).where(condition);
        return;
      }
      const data = result === "empty" ? null : projection.parse(result);
      await db.transaction(async tx => {
        const [updated] = await tx.update(snapshots).set({
          projection: data, releaseId: data?.releaseId ?? null, fetchedAt: new Date(),
          status: data ? "complete" : "empty", version, failures: 0,
          retryAt: new Date(Date.now() + (data ? 30 : 7) * 24 * hour),
        }).where(and(condition, sql`exists (select 1 from ${albums} where ${albums.id} = ${albumId}
          and ${albums.musicbrainzReleaseGroupId} = ${groupId})`)).returning({ id: snapshots.albumId });
        if (!updated) return;
        await tx.delete(albumCredits).where(eq(albumCredits.albumId, albumId));
        await tx.delete(albumWorks).where(eq(albumWorks.albumId, albumId));
        if (!data) return;
        function rows(scope: string, sourceId: string, credits: Projection["credits"]) {
          return credits.map(({ artistId, name, roleId, instrumentId }, position) =>
            ({ albumId, scope, sourceId, artistId, name, roleId, instrumentId, position }));
        }
        const credits = [...rows("release", data.releaseId, data.credits),
          ...data.tracks.flatMap(t => rows("recording", t.recordingId, t.credits))];
        const works = data.tracks.flatMap(t => t.works.map(w => ({ albumId, recordingId: t.recordingId, ...w })));
        if (credits.length) await tx.insert(albumCredits).values(credits).onConflictDoNothing();
        if (works.length) await tx.insert(albumWorks).values(works).onConflictDoNothing();
      });
    },
  };
}

export async function readCredits(db: Pick<NodePgDatabase, "select">, albumId: string, groupId: string): Promise<CreditView> {
  const match = and(eq(snapshots.albumId, albumId), eq(snapshots.groupId, groupId));
  const [row] = await db.select().from(snapshots).where(match);
  const refresh = !row || row.retryAt.getTime() <= Date.now();
  const saved = row?.version === version && row.status !== "ambiguous"
    ? projection.safeParse(row.projection).data : null;
  const details = saved && saved.releaseId === row?.releaseId ? saved : null;
  return { details, stale: !!details && (row.status !== "complete" || refresh), refresh };
}
