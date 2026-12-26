import "server-only";
import { manualSearch } from "./scan-time";
import { and, eq, gte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import {
  aiCredentials,
  aiUsage,
  libraryItems,
  scans,
  userSettings,
} from "../../db/schema/app";
import type { Provider } from "../../lib/ai-settings";
import type { seal } from "../../lib/encryption";
import type { AIConfig } from "../ai/config";
import { AIError, type Usage } from "../ai/errors";
import { ownedBy } from "./ownership";

type Entry = Pick<
  typeof aiUsage.$inferInsert,
  "provider" | "model" | "operation" | "billingMode" | "requestId" | "scanId"
> & { libraryItemId?: string | null };

function utcDay(now: Date) {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return { start, resetAt: new Date(start.getTime() + 86400000).toISOString() };
}

export function aiRepository(db: NodePgDatabase, owner: { id: string }) {
  const userId = owner.id;
  const scope = ownedBy(owner);
  const matches = (provider: Provider) =>
    and(eq(aiCredentials.userId, userId), eq(aiCredentials.provider, provider));

  const usedToday = sql<number>`count(distinct coalesce(${aiUsage.scanId}, ${aiUsage.detachedQuotaId})) filter (where ${aiUsage.userId} = ${userId})::int`;
  function overBudget(limits: NonNullable<AIConfig["hosted"]>) {
    return sql<boolean>`coalesce(sum(coalesce(${aiUsage.estimatedCost}, ${aiUsage.reservedCost},
      ${limits.budget}::numeric / 1000000)), 0) * 1000000 + ${limits.reserve} > ${limits.budget}`;
  }

  return {
    async settings() {
      const [row] = await db
        .select({
          preferredProvider: userSettings.preferredProvider,
          billingMode: userSettings.billingMode,
        })
        .from(userSettings)
        .where(scope.settings);
      return row ?? { preferredProvider: null, billingMode: null };
    },
    async configure(
      preferredProvider: Provider,
      billingMode: "byok" | "hosted",
    ) {
      const values = { preferredProvider, billingMode };
      const [row] = await db
        .insert(userSettings)
        .values({ userId, ...values })
        .onConflictDoUpdate({ target: userSettings.userId, set: values })
        .returning({ previous: sql<Provider | null>`old.preferred_provider` });
      return row.previous !== preferredProvider;
    },
    async present() {
      return db
        .select({ provider: aiCredentials.provider })
        .from(aiCredentials)
        .where(eq(aiCredentials.userId, userId));
    },
    async read(provider: Provider) {
      const [row] = await db
        .select()
        .from(aiCredentials)
        .where(matches(provider));
      if (!row) throw new AIError("KEY_REQUIRED");
      return row;
    },
    async save(provider: Provider, encrypted: ReturnType<typeof seal>) {
      const [row] = await db
        .insert(aiCredentials)
        .values({ userId, provider, ...encrypted })
        .onConflictDoUpdate({
          target: [aiCredentials.userId, aiCredentials.provider],
          set: encrypted,
        })
        .returning({ added: sql<boolean>`old.id is null` });
      return row.added;
    },
    async remove(provider: Provider) {
      return (
        (await db.delete(aiCredentials).where(matches(provider))).rowCount === 1
      );
    },
    async allowance(limits: AIConfig["hosted"]) {
      const { start, resetAt } = utcDay(new Date());
      const [row] = await db
        .select({
          used: usedToday,
          unavailable: limits ? overBudget(limits) : sql<boolean>`true`,
        })
        .from(aiUsage)
        .where(
          and(eq(aiUsage.billingMode, "hosted"), gte(aiUsage.createdAt, start)),
        );
      return {
        limit: limits?.limit ?? null,
        used: row.used,
        resetAt,
        hostedAvailable: !row.unavailable,
      };
    },
    async reserve({ libraryItemId, ...entry }: Entry, limits: AIConfig["hosted"]) {
      await db.transaction(async (tx) => {
        // Only the check and ledger insert are serialized. No provider I/O in this transaction.
        if (entry.billingMode === "hosted") {
          await tx.execute(sql`select pg_advisory_xact_lock(301, 1)`);
        } else if (entry.operation === "validate") {
          await tx.execute(
            sql`select pg_advisory_xact_lock(302, hashtext(${userId}))`,
          );
        }
        if (entry.operation === "enrich") {
          await tx.execute(
            sql`select pg_advisory_xact_lock(303, hashtext(${userId}))`,
          );
        }
        const now = new Date();
        if (entry.operation === "validate" || entry.operation === "enrich") {
          const limit = entry.operation === "validate" ? 5 : 10;
          const recent = await tx
            .select({ id: aiUsage.id })
            .from(aiUsage)
            .where(
              and(
                eq(aiUsage.userId, userId),
                eq(aiUsage.operation, entry.operation),
                gte(aiUsage.createdAt, new Date(now.getTime() - 60000)),
              ),
            )
            .limit(limit);
          if (recent.length >= limit) throw new AIError("RATE_LIMIT");
        }
        // A Library-only album has no scan FK. Lock its membership and count
        // hosted retries against one quota slot without fabricating History.
        if (libraryItemId) {
          if (entry.operation !== "enrich" || entry.scanId) throw new AIError("INVALID_INPUT");
          const [saved] = await tx.select({ albumId: libraryItems.albumId }).from(libraryItems)
            .where(scope.record(libraryItems, libraryItemId)).for("key share");
          if (!saved) throw new AIError("NOT_FOUND");
          // A shop assignment may have committed between album access and reservation.
          const [assigned] = await tx.select({ id: scans.id }).from(scans)
            .where(and(scope.scans, eq(scans.albumId, saved.albumId), eq(scans.status, "completed"),
              eq(scans.idempotencyKey, "library:" + libraryItemId))).for("key share");
          if (assigned) entry.scanId = assigned.id;
        } else if (entry.operation !== "validate") {
          if (!entry.scanId) throw new AIError("INVALID_INPUT");
          const [scan] = await tx
            .select({ id: scans.id })
            .from(scans)
            .where(and(scope.record(scans, entry.scanId),
              entry.operation === "enrich" ? eq(scans.status, "completed") : sql`not ${manualSearch}`))
            .for("key share");
          if (!scan) throw new AIError("NOT_FOUND");
        }
        let reservedCost: string | null = null;
        if (entry.billingMode === "hosted") {
          const quotaId = entry.scanId ?? libraryItemId;
          if (!limits || !quotaId) throw new AIError("NOT_CONFIGURED");
          const [state] = await tx
            .select({
              used: usedToday,
              sameDiscovery: sql<boolean>`bool_or(${aiUsage.userId} = ${userId} and coalesce(${aiUsage.scanId}, ${aiUsage.detachedQuotaId}) = ${quotaId})`,
              overBudget: overBudget(limits),
            })
            .from(aiUsage)
            .where(
              and(
                eq(aiUsage.billingMode, "hosted"),
                gte(aiUsage.createdAt, utcDay(now).start),
              ),
            );
          if (!state.sameDiscovery && state.used >= limits.limit)
            throw new AIError("QUOTA");
          if (state.overBudget) throw new AIError("HOSTED_UNAVAILABLE");
          reservedCost =
            (BigInt(limits.reserve) / 1000000n).toString() +
            "." +
            (limits.reserve % 1000000).toString().padStart(6, "0");
        }
        const inserted = await tx
          .insert(aiUsage)
          .values({
            ...entry,
            detachedQuotaId: entry.billingMode === "hosted" && !entry.scanId ? libraryItemId : null,
            userId,
            status: "reserved",
            createdAt: now,
            reservedCost,
            currency: reservedCost ? "USD" : null,
          })
          .onConflictDoNothing()
          .returning({ id: aiUsage.id });
        if (!inserted.length) throw new AIError("DUPLICATE_REQUEST");
      });
    },
    async finish(
      requestId: string,
      status: "succeeded" | "failed" | "unknown",
      usage: Usage,
    ) {
      await db
        .update(aiUsage)
        .set({
          status,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          estimatedCost: usage.estimatedCost,
          currency: usage.estimatedCost != null ? "USD" : undefined,
        })
        .where(
          and(
            eq(aiUsage.requestId, requestId),
            eq(aiUsage.userId, userId),
            eq(aiUsage.status, "reserved"),
          ),
        );
    },
  };
}
