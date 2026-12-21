import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { dictionary } from "../../db/schema/app";
import { categoryOf, suggestions, tagFields, type Changes, type InsightContent } from "../../lib/insights";
import { normalize } from "../../lib/vocabulary-match.mts";
import { AIError } from "../ai/errors";

const search = z.strictObject({
  category: z.enum(tagFields),
  q: z.string().max(80).regex(/^[^\p{Cc}]*$/u).default(""),
  offset: z.string().regex(/^\d{1,8}$/).transform(Number).optional(),
});

// Shared catalogue only. Authentication is enforced by accountRoute.
export async function tagSuggestions(db: NodePgDatabase, params: URLSearchParams) {
  const parsed = search.safeParse(Object.fromEntries(params));
  if (!parsed.success || [...params.keys()].some(key => params.getAll(key).length !== 1)) {
    throw new AIError("INVALID_INPUT");
  }
  const { category, q, offset = 0 } = parsed.data;
  const term = normalize(q);
  const rows = await db.execute(sql`
    select t.id, t.vocabulary_label as label
    from tags t
    where t.category=${categoryOf(category)} and t.active
      and (strpos(lower(t.vocabulary_label), ${term}) > 0 or exists (
        select 1 from vocabulary_aliases a where a.category=t.category and a.active
          and a.vocabulary_key=t.vocabulary_key and strpos(a.alias, ${term}) > 0
      ))
    order by (lower(t.vocabulary_label)=${term}) desc,
      (strpos(lower(t.vocabulary_label), ${term})=1) desc, lower(t.vocabulary_label), t.id
    limit 21 offset ${offset}
  `);
  return suggestions.parse({ items: rows.rows.slice(0, 20), next: rows.rows.length > 20 ? offset + 20 : null });
}

// Keep membership stable until the edit commits. The legacy JSON payload
// retains canonical labels for backfill and compatibility with older readers.
export async function resolveChanges(db: NodePgDatabase, changes: Changes) {
  const ids = tagFields.flatMap(field => changes[field] ?? []);
  const rows = ids.length ? await db.select().from(dictionary)
    .where(and(eq(dictionary.active, true), inArray(dictionary.id, ids))).for("share") : [];
  const byId = new Map(rows.map(row => [row.id, row]));
  const result: Partial<InsightContent> = {};
  if (changes.summary !== undefined) result.summary = changes.summary;
  if (changes.context !== undefined) result.context = changes.context;
  for (const field of tagFields) {
    if (!changes[field]) continue;
    result[field] = changes[field].map(id => {
      const tag = byId.get(id);
      if (!tag?.vocabularyLabel || tag.category !== categoryOf(field)) throw new AIError("INVALID_INPUT");
      return tag.vocabularyLabel;
    });
  }
  return result;
}
