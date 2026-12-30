import "server-only";
import { isIP } from "node:net";
import { z } from "zod";
import { mbid } from "../../lib/metadata";
import { shopSlug } from "../../lib/shops";
import type { publicDiscoverRepository } from "../repositories/public-discover";

type Repository = ReturnType<typeof publicDiscoverRepository>;
type Data = Awaited<ReturnType<Repository[keyof Repository]>>;
type Entry = { value: Promise<Data>; expires: number };
const request = z.discriminatedUnion("page", [
  z.object({ page: z.literal("directory") }),
  z.object({ page: z.literal("shop"), slug: shopSlug }),
  z.object({ page: z.literal("catalogue"), query: z.string().trim().max(100).regex(/^[^\p{Cc}]*$/u), after: mbid.optional() }),
  z.object({ page: z.literal("album"), group: mbid }),
]);

function reject(status: 429 | 503) {
  return { status, headers: { "Retry-After": "1", "Cache-Control": "no-store" } } as const;
}

// Keep a single budget across all Discover paths, including prefetches.
export function discoverLimiter() {
  const buckets = new Map<string, { creditMs: number; time: number }>();
  function admit(ip: string, now: number) {
    const prior = buckets.get(ip);
    const creditMs = prior ? Math.min(10000, prior.creditMs + now - prior.time) : 10000;
    if (creditMs < 1000) return false;
    buckets.delete(ip);
    // Insertion order tracks the last accepted request. Fully refilled
    // buckets can be forgotten without granting an extra burst.
    for (const [address, bucket] of buckets) {
      if (now - bucket.time < 10000) break;
      buckets.delete(address);
    }
    if (buckets.size >= 10000) return false;
    buckets.set(ip, { creditMs: creditMs - 1000, time: now });
    return true;
  }

  return (ip: string) => {
    if (!isIP(ip)) return reject(503);
    return admit(ip, Math.floor(performance.now())) ? null : reject(429);
  };
}

export function publicDiscover(repo: Repository, maxConcurrent = 4) {
  const limit = discoverLimiter();
  const cache = new Map<string, Entry>();
  let active = 0;
  const stats = { hits: 0, loads: 0, throttled: 0, unavailable: 0 };

  function unavailable() {
    stats.unavailable++;
    return reject(503);
  }

  return {
    stats: () => ({ ...stats, active }),
    invalidate: () => cache.clear(),
    async read(ip: string, input: unknown) {
      const denied = limit(ip);
      if (denied) {
        if (denied.status === 429) stats.throttled++;
        else stats.unavailable++;
        return denied;
      }
      return this.readAdmitted(input);
    },
    // Next proxy has already charged this request, including metadata and HTML.
    async readAdmitted(input: unknown) {
      const page = request.safeParse(input).data;
      if (!page) return { status: 404 } as const;
      const key = JSON.stringify(page);
      const now = performance.now();
      let entry = cache.get(key);
      if (entry && entry.expires > now) {
        stats.hits++;
      } else {
        if (active >= maxConcurrent) return unavailable();
        cache.delete(key);
        if (cache.size >= 128) {
          for (const [id, item] of cache) {
            if (item.expires !== Infinity) {
              cache.delete(id);
              break;
            }
          }
        }
        active++;
        stats.loads++;
        const value = Promise.resolve().then(async (): Promise<Data> => {
          if (page.page === "directory") return repo.directory();
          if (page.page === "shop") return repo.shop(page.slug);
          if (page.page === "catalogue") return repo.catalogue(page.query, page.after);
          return repo.album(page.group);
        }).finally(() => { active--; });
        entry = { value, expires: Infinity };
        cache.set(key, entry);
      }
      try {
        const data = await entry.value;
        if (data === null) {
          if (cache.get(key) === entry) cache.delete(key);
          return { status: 404 } as const;
        }
        if (entry.expires === Infinity) entry.expires = performance.now() + 30000;
        return { status: 200, data } as const;
      } catch {
        if (cache.get(key) === entry) cache.delete(key);
        return unavailable();
      }
    },
  };
}
