import "server-only";
import { z } from "zod";
import { getDb } from "../../db";
import { metadataRepository } from "../repositories/metadata";
import { candidate, MetadataError, searchInput, type Candidate } from "../metadata/contracts";
import { musicBrainz, type ScanTrace } from "../metadata/musicbrainz";

type Repository = ReturnType<typeof metadataRepository>;
type Album = Awaited<ReturnType<Repository["save"]>>;

function singleFlight<T>(flights: Map<string, Promise<T>>, key: string, load: () => Promise<T>) {
  const current = flights.get(key);
  if (current) return current;
  const pending = load().finally(() => flights.delete(key));
  flights.set(key, pending);
  return pending;
}

const normalize = (value: string) => value.normalize("NFC").toLowerCase().replace(/\s+/g, " ");

function checkIdentity(selected: Candidate, result: Candidate) {
  if (selected.musicbrainzId !== result.musicbrainzId ||
      normalize(selected.artist) !== normalize(result.artist) ||
      normalize(selected.title) !== normalize(result.title)) throw new MetadataError("MISMATCH");
}

export function metadataService(repo: Repository, provider: Pick<ReturnType<typeof musicBrainz>, "lookup" | "search">, ttlMs: number) {
  const searches = new Map<string, { expires: number; results: Candidate[] }>();
  const pendingSearches = new Map<string, Promise<Candidate[]>>();
  const verifications = new Map<string, Promise<Album>>();
  const attempts = new Map<string, number[]>();

  return {
    async search(owner: { id: string }, input: unknown, scan?: ScanTrace) {
      const parsed = searchInput.safeParse(input);
      if (!parsed.success) throw new MetadataError("INVALID_INPUT");
      const now = Date.now();
      for (const [id, times] of attempts) {
        if (times[times.length - 1] <= now - 60000) attempts.delete(id);
      }
      const recent = (attempts.get(owner.id) ?? []).filter((t) => t > now - 60000);
      if (recent.length >= 10) throw new MetadataError("RATE_LIMIT");
      attempts.set(owner.id, [...recent, now]);

      const key = JSON.stringify(parsed.data);
      const cached = searches.get(key);
      if (cached && cached.expires > now) return cached.results;
      return singleFlight(pendingSearches, key, async () => {
        const results = await provider.search(parsed.data, scan);
        if (ttlMs > 0) {
          searches.delete(key);
          if (searches.size >= 100) searches.delete(searches.keys().next().value!);
          searches.set(key, { expires: Date.now() + ttlMs, results });
        }
        return results;
      });
    },

    // Internal only. Selection and personal scan state belong to the scanning phase.
    async verify(input: unknown, scan?: ScanTrace): Promise<Album> {
      const selected = candidate.safeParse(input).data;
      if (!selected) throw new MetadataError("INVALID_INPUT");
      const id = selected.musicbrainzId;
      const key = JSON.stringify([id, normalize(selected.artist), normalize(selected.title)]);
      return singleFlight(verifications, key, async () => {
        const cached = await repo.find(id);
        if (cached && ttlMs > 0 && cached.fetchedAt.getTime() + ttlMs > Date.now()) {
          checkIdentity(selected, cached);
          return cached;
        }
        const group = await provider.lookup(id, scan);
        checkIdentity(selected, group);
        const saved = await repo.save(group, new Date());
        checkIdentity(selected, saved);
        return saved;
      });
    },
  };
}

let service: ReturnType<typeof metadataService> | undefined;
export function getMetadata() {
  const seconds = z.string().regex(/^[1-9]\d*$/).transform(Number)
    .pipe(z.int().max(Math.floor(Number.MAX_SAFE_INTEGER / 1000)))
    .safeParse(process.env.MUSICBRAINZ_CACHE_TTL_SECONDS).data;
  return service ??= metadataService(
    metadataRepository(getDb()), musicBrainz(process.env.MUSICBRAINZ_USER_AGENT), (seconds ?? 0) * 1000,
  );
}
