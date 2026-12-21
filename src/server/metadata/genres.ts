import "server-only";
import { z } from "zod";
import { mbid, text } from "../../lib/metadata";

const evidence = z.object({
  genres: z.array(z.object({ id: mbid, count: z.int32(), name: text })).max(500),
});

export type GenreEvidence = { id: string; count: number }[];

// A partial list cannot safely replace a complete snapshot. Only an explicit []
// establishes absence. Do not retain upstream names or arbitrary community tags.
export function parseGenres(raw: unknown): GenreEvidence | undefined {
  const valid = evidence.safeParse(raw);
  if (!valid.success) return undefined;
  const counts = new Map<string, number>();
  for (const { id, count } of valid.data.genres) {
    counts.set(id, Math.max(counts.get(id) ?? count, count));
  }
  return [...counts].map(([id, count]) => ({ id, count }));
}
