import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { albumDetails } from "../../lib/scans";
import { AIError } from "../ai/errors";
import { provisionalRepository } from "../repositories/provisional";
import { getMetadata } from "./metadata";

const input = z.union([z.strictObject({}), z.strictObject({ details: albumDetails })]);
const normalize = (value: string) => value.normalize("NFC").trim().toLowerCase().replace(/\s+/g, " ");

export async function checkProvisional(db: NodePgDatabase, owner: { id: string }, id: string, body: unknown,
  metadata = getMetadata()) {
  const parsed = input.safeParse(body);
  if (!parsed.success || !z.uuid().safeParse(id).success) throw new AIError("INVALID_INPUT");
  const repo = provisionalRepository(db, owner, id);
  const claim = await repo.claim(metadata.isFresh, "details" in parsed.data ? parsed.data.details : undefined);
  if (!claim) return { albumId: id };
  const { row, local } = claim;
  if (local) return { albumId: await repo.link(local) ?? id };
  const query = { artist: row.artistCredit, title: row.title };
  const trace = { requestId: randomUUID(), deadline: Date.now() + 12000, refresh: true };
  const matches = (item: { artist: string; title: string; firstReleaseDate: string | null }) =>
    normalize(item.artist) === normalize(query.artist) && normalize(item.title) === normalize(query.title) &&
    (!row.firstReleaseDate || item.firstReleaseDate?.slice(0, 4) === row.firstReleaseDate);
  let target;
  try {
    const exact = (await metadata.search(owner, query, trace)).filter(matches);
    if (exact.length === 1) {
      const verified = await metadata.verify(exact[0], trace);
      if (matches(verified)) target = verified;
    }
  } catch {
    // The short lease already schedules another attempt after an outage.
    return { albumId: id };
  }
  if (target) {
    const albumId = await repo.link(target);
    if (albumId) return { albumId };
  }
  await repo.miss(row.verificationMisses);
  return { albumId: id };
}
