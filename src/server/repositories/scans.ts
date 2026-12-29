import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { albums, scans } from "../../db/schema/app";
import { provider } from "../../lib/ai-settings";
import {
  albumDetails,
  coverIssue,
  scanProblem,
  scanChoice,
  scanView,
  type ScanChoice,
} from "../../lib/scans";
import { identification } from "../ai/contracts";
import { candidate } from "../metadata/contracts";
import { ScanError } from "../scanner/errors";
import { activeShop } from "./shops";
import { ownedBy } from "./ownership";

const progress = z.object({
  revision: z.uuid(),
  choice: scanChoice.optional(),
  coverIssue: coverIssue.optional(),
  recognitionProvider: provider.optional(),
  hints: identification.shape.candidates.default([]),
  matches: z.array(candidate).max(50).default([]),
  alternatives: z.array(candidate).max(10).optional(),
  selected: candidate.optional(),
  provisional: albumDetails.optional(),
  confirmedRevision: z.uuid().optional(),
  method: z.enum(["automatic", "suggestion", "manual"]).optional(),
  failure: z.object({ status: z.int(), error: scanProblem }).optional(),
  deadline: z.number().optional(),
});
type Progress = z.input<typeof progress>;
type Row = typeof scans.$inferSelect;
function unpack(row: Row) {
  const state = progress.safeParse(row.candidates);
  if (!state.success) throw new ScanError("CONFLICT");
  return {
    id: row.id,
    albumId: row.albumId,
    hasShop: !!row.shopId,
    status: row.status,
    ...state.data,
  };
}
export type Attempt = ReturnType<typeof unpack>;

export function canRetrySavedImage(row: Attempt) {
  return row.status === "needs_confirmation" && !row.matches.length &&
    row.coverIssue !== "not_a_cover" && !!row.choice;
}

function retryStep(row: Attempt) {
  if (row.status !== "failed") return null;
  if (row.selected || row.hints.length) return "metadata";
  return "image";
}

export function view(row: Attempt, saved = false) {
  return scanView.parse({
    id: row.id,
    status: row.status,
    revision: row.revision,
    albumId: row.albumId,
    recognitionProvider: row.recognitionProvider,
    coverIssue: row.coverIssue,
    candidates: row.matches,
    retryCandidateId: row.status === "failed" ? row.selected?.musicbrainzId : undefined,
    alternatives: row.alternatives,
    verified: row.albumId ? row.selected ?? null : null,
    provisional: row.provisional,
    error: row.failure?.error ?? null,
    suggestion: saved || row.status === "needs_confirmation" || row.status === "failed" ? row.hints[0] : undefined,
    retry: saved && canRetrySavedImage(row) ? "image" : retryStep(row),
  });
}

export function scanRepository(db: NodePgDatabase, owner: { id: string }) {
  const userId = owner.id;
  const scope = ownedBy(owner);
  return {
    async create(
      idempotencyKey: string,
      deadline: number,
      choice?: ScanChoice,
      shopId?: string,
      capturedAt?: Date,
    ) {
      const match = and(scope.scans, eq(scans.idempotencyKey, idempotencyKey));
      const insert = (connection: NodePgDatabase) => connection
        .insert(scans)
        .values({
          userId,
          shopId,
          capturedAt,
          idempotencyKey,
          status: "identifying",
          candidates: { revision: randomUUID(), deadline, choice },
        })
        .onConflictDoNothing({ target: [scans.userId, scans.idempotencyKey] })
        .returning();
      const [created] = shopId ? await db.transaction(async tx => {
        if (await activeShop(tx, owner, shopId)) return insert(tx);
        // Replays still resolve to their original attempt after a shop closes.
        const [prior] = await tx.select({ id: scans.id }).from(scans).where(match);
        if (!prior) throw new ScanError("INVALID_SHOP");
        return [];
      }) : await insert(db);
      if (created) return { created: true, row: unpack(created) };
      const [existing] = await db.select().from(scans).where(match);
      if (!existing) throw new ScanError("CONFLICT");
      return { created: false, row: unpack(existing) };
    },
    async readByKey(key: string) {
      const [row] = await db.select().from(scans)
        .where(and(scope.scans, eq(scans.idempotencyKey, key)));
      if (!row) throw new ScanError("NOT_FOUND");
      return unpack(row);
    },
    async read(id: string) {
      const [row] = await db
        .select()
        .from(scans)
        .where(scope.record(scans, id));
      if (!row) throw new ScanError("NOT_FOUND");
      return unpack(row);
    },
    async saveProvisional(row: Attempt, details: NonNullable<Progress["provisional"]>) {
      return db.transaction(async tx => {
        const previous = row.hints[0];
        const changed = !previous || previous.title !== details.title || previous.artist !== details.artist ||
          previous.year !== details.year;
        const missed = !changed && !row.failure;
        const delay = changed ? 0 : missed ? 7 * 86400000 : 15 * 60000;
        const [album] = await tx.insert(albums).values({
          provisionalOwner: userId, title: details.title, artistCredit: details.artist,
          firstReleaseDate: details.year?.toString() ?? null, fetchedAt: new Date(),
          provenance: { source: "user" }, metadata: {},
          verifyAfter: new Date(Date.now() + delay), verificationMisses: missed ? 1 : 0,
        }).returning({ id: albums.id });
        return scanRepository(tx, owner).move(row, "completed", {
          provisional: details, confirmedRevision: row.revision,
        }, album.id);
      });
    },
    // One writer can consume this revision. Provider calls never run inside transactions.
    async move(
      row: Attempt,
      status: Row["status"],
      data: Omit<Progress, "revision">,
      albumId?: string,
    ) {
      const next = progress.parse({
        choice: row.choice,
        method: status === "completed" ? undefined : row.method,
        recognitionProvider: row.recognitionProvider,
        ...data,
        revision: randomUUID(),
      });
      const [updated] = await db
        .update(scans)
        .set({
          status,
          candidates: next,
          errorCode: next.failure?.error.code ?? null,
          ...(albumId && { albumId, scannedAt: new Date() }),
        })
        .where(
          and(
            scope.record(scans, row.id),
            eq(scans.status, row.status),
            sql`${scans.candidates}->>'revision' = ${row.revision}`,
          ),
        )
        .returning();
      if (!updated) throw new ScanError("CONFLICT");
      return unpack(updated);
    },
  };
}
