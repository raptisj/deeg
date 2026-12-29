import "server-only";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Candidate } from "../../lib/metadata";
import type { Projection } from "../../lib/credits";
import { AIError } from "../ai/errors";
import { MetadataError } from "../metadata/contracts";
import { musicBrainz } from "../metadata/musicbrainz";
import { creditRepository } from "../repositories/credits";
import { confirmedAlbum } from "../repositories/metadata";

export function creditFlags() {
  const display = process.env.MUSICBRAINZ_CREDITS_DISPLAY === "true";
  return { display, fetch: process.env.MUSICBRAINZ_CREDITS_FETCH === "true",
    connections: display && process.env.MUSICBRAINZ_CONNECTIONS === "true" };
}

type Load = (group: Candidate) => Promise<Projection | "ambiguous" | "empty">;
const pending = new Map<string, Promise<void>>();
const attempts = new Map<string, number[]>();

function limit(id: string) {
  const cutoff = Date.now() - 60000;
  for (const [key, times] of attempts) if (times.at(-1)! <= cutoff) attempts.delete(key);
  const recent = (attempts.get(id) ?? []).filter(time => time > cutoff);
  if (recent.length >= 5) throw new AIError("RATE_LIMIT");
  attempts.set(id, [...recent, Date.now()]);
}

export async function refreshCredits(db: NodePgDatabase, owner: { id: string }, albumId: string,
  load: Load = musicBrainz(process.env.MUSICBRAINZ_USER_AGENT).credits) {
  const flags = creditFlags();
  if (!flags.fetch) throw new AIError("NOT_FOUND");
  const record = await confirmedAlbum(db, owner, albumId);
  if (!record?.album.musicbrainzId) throw new AIError("NOT_FOUND");
  limit(owner.id);
  const { musicbrainzId, artist, title, firstReleaseDate } = record.album;
  const repo = creditRepository(db, albumId, musicbrainzId);
  async function update() {
    const claim = await repo.claim();
    if (!claim) return;
    const result = await load({ musicbrainzId, artist, title, firstReleaseDate }).catch((error: unknown) =>
      error instanceof MetadataError && error.code === "MISMATCH" ? "ambiguous" as const : "failed" as const);
    await repo.finish(claim.generation, result, claim.failures);
  }
  let flight = pending.get(musicbrainzId);
  if (!flight) {
    flight = update().finally(() => pending.delete(musicbrainzId));
    pending.set(musicbrainzId, flight);
  }
  await flight;
  if (!await confirmedAlbum(db, owner, albumId)) throw new AIError("NOT_FOUND");
  return flags.display ? repo.read() : { details: null, refresh: false, stale: false };
}
