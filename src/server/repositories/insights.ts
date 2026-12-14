import "server-only";
import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albumInsights as table } from "../../db/schema/app";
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
  return {
    async read(albumId: string, version: Version) {
      const [row] = await db.select().from(table).where(and(
        ownedBy(owner).insights, eq(table.albumId, albumId), eq(table.provider, version.provider),
        eq(table.model, version.model), eq(table.promptVersion, version.promptVersion),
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
