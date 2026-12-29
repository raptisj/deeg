import "server-only";
import { createHash } from "node:crypto";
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

const candidates = z.array(candidate).max(10);
const emptySearchTtlMs = 60 * 60 * 1000;

function checkIdentity(selected: Candidate, result: Candidate) {
  if (selected.musicbrainzId !== result.musicbrainzId ||
      normalize(selected.artist) !== normalize(result.artist) ||
      normalize(selected.title) !== normalize(result.title)) throw new MetadataError("MISMATCH");
}

export function metadataService(repo: Repository, provider: Pick<ReturnType<typeof musicBrainz>, "lookup" | "search">, ttlMs = 365 * 24 * 60 * 60 * 1000) {
  const manualSearches = new Map<string, { expires: number; results: Candidate[] }>();
  const pendingSearches = new Map<string, Promise<Candidate[]>>();
  const verifications = new Map<string, Promise<Album>>();
  const attempts = new Map<string, number[]>();

  function isFresh(fetchedAt: Date) {
    return ttlMs > 0 && fetchedAt.getTime() + ttlMs > Date.now();
  }

  return {
    isFresh,
    async search(owner: { id: string }, input: unknown, scan?: ScanTrace & { refresh?: boolean }) {
      const parsed = searchInput.safeParse(input);
      if (!parsed.success) throw new MetadataError("INVALID_INPUT");
      const now = Date.now();
      for (const [id, times] of attempts) {
        if (times[times.length - 1] <= now - 60000) attempts.delete(id);
      }
      const recent = (attempts.get(owner.id) ?? []).filter((t) => t > now - 60000);
      if (recent.length >= 10) throw new MetadataError("RATE_LIMIT");
      attempts.set(owner.id, [...recent, now]);

      const query = parsed.data;
      const structured = "artist" in query;
      const key = structured
        ? createHash("sha256").update(JSON.stringify([normalize(query.artist), normalize(query.title)])).digest("hex")
        : JSON.stringify(query);
      const lifetime = (results: Candidate[]) => results.length ? ttlMs : Math.min(ttlMs, emptySearchTtlMs);

      const metrics = scan?.metrics;
      const flight = scan?.refresh ? "refresh:" + key : key;
      if (metrics && pendingSearches.has(flight)) metrics.cache = "shared";
      return singleFlight(pendingSearches, flight, async () => {
        if (ttlMs <= 0) return provider.search(query, scan);
        if (structured) {
          const row = scan?.refresh ? undefined : await repo.findSearch(key);
          if (row) {
            const results = candidates.safeParse(row.results).data;
            if (results && row.fetchedAt.getTime() + lifetime(results) > Date.now()) {
              if (metrics) metrics.cache = "hit";
              return results;
            }
          }
        } else {
          const cached = manualSearches.get(key);
          if (cached && cached.expires > now) {
            if (metrics) metrics.cache = "hit";
            return cached.results;
          }
        }

        const results = await provider.search(query, scan);
        if (structured) {
          await repo.saveSearch(key, results, new Date(now));
        } else {
          manualSearches.delete(key);
          if (manualSearches.size >= 100) manualSearches.delete(manualSearches.keys().next().value!);
          manualSearches.set(key, { expires: now + lifetime(results), results });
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
        if (cached && isFresh(cached.fetchedAt)) {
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
  const override = process.env.MUSICBRAINZ_CACHE_TTL_SECONDS;
  const seconds = z.string().regex(/^[1-9]\d*$/).transform(Number)
    .pipe(z.int().max(Math.floor(Number.MAX_SAFE_INTEGER / 1000)))
    .safeParse(override).data;
  return service ??= metadataService(
    metadataRepository(getDb()), musicBrainz(process.env.MUSICBRAINZ_USER_AGENT),
    override ? (seconds ?? 0) * 1000 : undefined,
  );
}
