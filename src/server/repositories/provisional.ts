import "server-only";
import { randomUUID } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albums, albumInsights, libraryItems, scans } from "../../db/schema/app";
import type { AlbumDetails } from "../../lib/scans";
import type { Candidate } from "../../lib/metadata";
import { AIError } from "../ai/errors";
import { ownedBy } from "./ownership";
import { confirmedAlbum, fromVerifiedRow } from "./metadata";

// Exact whole fields only. Two rows are enough to rule out a unique local identity.
function normalized(value: string | typeof albums.artistCredit | typeof albums.title) {
  return sql`lower(trim(regexp_replace(normalize(${value}, NFC), '[[:space:]]+', ' ', 'g')))`;
}

export function provisionalRepository(db: NodePgDatabase, owner: { id: string }, id: string) {
  const scope = ownedBy(owner);
  const own = and(eq(albums.id, id), eq(albums.provisionalOwner, owner.id));
  const claimId = randomUUID();
  const claimed = and(own, sql`${albums.metadata}->>'claim' = ${claimId}`);
  const later = (days: number) => new Date(Date.now() + days * 86400000);

  return {
    async claim(isFresh: (date: Date) => boolean, edit?: AlbumDetails) {
      return db.transaction(async tx => {
        const [row] = await tx.select().from(albums).where(own).for("update");
        if (!row || !await confirmedAlbum(tx, owner, id)) throw new AIError("NOT_FOUND");
        const changed = edit && (edit.artist !== row.artistCredit || edit.title !== row.title ||
          (edit.year?.toString() ?? null) !== row.firstReleaseDate);
        const year = edit ? edit.year?.toString() : row.firstReleaseDate;
        const candidates = await tx.select().from(albums).where(and(
          isNull(albums.provisionalOwner), isNotNull(albums.musicbrainzReleaseGroupId),
          sql`${normalized(albums.title)} = ${normalized(edit?.title ?? row.title)}`,
          sql`${normalized(albums.artistCredit)} = ${normalized(edit?.artist ?? row.artistCredit)}`,
          year ? sql`left(${albums.firstReleaseDate}, 4) = ${year}` : undefined,
        )).limit(2);
        const local = candidates.length === 1 && isFresh(candidates[0].fetchedAt)
          ? fromVerifiedRow(candidates[0]) : null;
        // Lease a due check. A later correction invalidates any in-flight lookup.
        const [updated] = await tx.update(albums).set({
          metadata: { claim: claimId }, verifyAfter: local && !changed ? row.verifyAfter : new Date(Date.now() + 15 * 60000),
          ...(changed && { artistCredit: edit.artist, title: edit.title,
            firstReleaseDate: edit.year?.toString() ?? null, verificationMisses: 0 }),
        }).where(and(own, local || changed ? undefined : lte(albums.verifyAfter, new Date()))).returning();
        if (changed) {
          await tx.update(scans).set({ candidates: sql`jsonb_set(${scans.candidates}, '{provisional}', ${JSON.stringify(edit)}::jsonb)` })
            .where(and(scope.scans, eq(scans.albumId, id)));
        }
        return updated && { row: updated, local };
      });
    },
    async miss(misses: number) {
      await db.update(albums).set({ metadata: {}, verificationMisses: misses + 1,
        verifyAfter: later(misses ? 30 : 7) }).where(claimed);
    },
    async link(target: Candidate & { id: string }) {
      return db.transaction(async tx => {
        const [source] = await tx.select().from(albums).where(claimed).for("update");
        if (!source || !await confirmedAlbum(tx, owner, id)) return null;
        const [row] = await tx.select().from(albums).where(eq(albums.id, target.id)).for("update");
        const verified = row && fromVerifiedRow(row);
        if (!verified || verified.musicbrainzId !== target.musicbrainzId ||
            verified.artist !== target.artist || verified.title !== target.title ||
            verified.firstReleaseDate !== target.firstReleaseDate) return null;
        const albumId = verified.id;
        const membership = await tx.select().from(libraryItems)
          .where(and(scope.library, inArray(libraryItems.albumId, [id, albumId]))).for("update");
        const profiles = await tx.select().from(albumInsights)
          .where(and(scope.insights, inArray(albumInsights.albumId, [id, albumId]))).for("update");
        // Never silently overwrite conflicting personal choices.
        if (membership.length === 2 && membership[0].status !== membership[1].status) return null;
        for (const profile of profiles.filter(item => item.albumId === id)) {
          const conflict = profiles.some(item => item.albumId === albumId && item.provider === profile.provider &&
            item.model === profile.model && (item.personal || profile.personal));
          if (conflict) return null;
        }
        if (membership.length === 2) {
          await tx.delete(libraryItems).where(and(scope.library, eq(libraryItems.albumId, id)));
        } else {
          await tx.update(libraryItems).set({ albumId }).where(and(scope.library, eq(libraryItems.albumId, id)));
        }
        for (const profile of profiles.filter(item => item.albumId === id)) {
          const duplicate = profiles.some(item => item.albumId === albumId && item.provider === profile.provider &&
            item.model === profile.model && item.promptVersion === profile.promptVersion);
          const match = and(scope.insights, eq(albumInsights.id, profile.id));
          if (duplicate) await tx.delete(albumInsights).where(match);
          else await tx.update(albumInsights).set({ albumId }).where(match);
        }
        const { artist, title, firstReleaseDate, musicbrainzId } = verified;
        const facts = JSON.stringify({ artist, title, firstReleaseDate, musicbrainzId });
        await tx.update(scans).set({ albumId, candidates: sql`jsonb_set(
          ${scans.candidates} - 'provisional' - 'confirmedRevision', '{selected}', ${facts}::jsonb)` })
          .where(and(scope.scans, eq(scans.albumId, id)));
        await tx.delete(albums).where(claimed);
        return albumId;
      });
    },
  };
}
