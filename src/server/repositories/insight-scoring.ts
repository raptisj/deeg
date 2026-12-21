import "server-only";
import { sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { z } from "zod";
import { categoryOf, tagFields, tagLimit, tagOption, type InsightContent, type Selections, type TagField, type TagOption } from "../../lib/insights";
import { normalize, resolver } from "../../lib/vocabulary-match.mts";

const keys = z.array(z.string().min(1).max(80)).max(tagLimit);
export const projection = z.strictObject({
  genres: keys, subgenres: keys, moods: keys, characteristics: keys, instrumentation: keys,
});

type Input = {
  raw: InsightContent;
  mapped?: z.infer<typeof projection>;
  community?: TagOption[];
};

export function labelsFor(selection: Selections) {
  const labels = (field: TagField) => selection[field].map(tag => tag.label);
  return {
    genres: labels("genres"), subgenres: labels("subgenres"), moods: labels("moods"),
    instrumentation: labels("instrumentation"), characteristics: labels("characteristics"),
  };
}

// Resolve the same active IDs for reads, scoring and generated labels. Batch
// all owned comparison candidates in one dictionary lookup.
export async function scoringProfiles(db: NodePgDatabase, records: Input[]): Promise<Selections[]> {
  const terms = new Set<string>();
  for (const { raw, mapped } of records) {
    for (const field of tagFields) {
      for (const value of (mapped ?? raw)[field]) terms.add(normalize(value));
    }
  }
  const requested = sql`any(${sql.param([...terms])}::text[])`;
  const result = await db.execute(sql`
    select t.id, t.category, t.vocabulary_key as key, t.vocabulary_label as label, a.kind, a.alias
    from tags t left join vocabulary_aliases a on a.category=t.category
      and a.vocabulary_key=t.vocabulary_key and a.active and a.alias=${requested}
    where t.active and (t.name=${requested} or lower(t.vocabulary_label)=${requested}
      or t.vocabulary_key=${requested} or a.alias is not null)
  `);
  const tags = [];
  const aliases = [];
  const options = new Map<string, TagOption>();
  for (const { category, key, id, label, alias, kind } of result.rows) {
    if (typeof category !== "string" || typeof key !== "string" || typeof label !== "string") continue;
    tags.push({ category, key, name: normalize(label), active: true });
    options.set(category + ":" + key, tagOption.parse({ id, label }));
    if (typeof alias === "string" && typeof kind === "string") {
      aliases.push({ category, key, alias, kind, active: true });
    }
  }
  const resolve = resolver({ tags, aliases });
  return records.map(({ raw, mapped, community }) => {
    function section(field: TagField) {
      const category = categoryOf(field);
      if (category === "genres" && community?.length) return field === "genres" ? community : [];
      const keys = mapped ? mapped[field] : raw[field].flatMap(term => {
        const match = resolve(field, term);
        return match && match.kind !== "ambiguous" ? [match.key] : [];
      });
      return [...new Set(keys)].flatMap(key => options.get(category + ":" + key) ?? []).slice(0, tagLimit);
    }
    return {
      genres: section("genres"), subgenres: section("subgenres"), moods: section("moods"),
      characteristics: section("characteristics"), instrumentation: section("instrumentation"),
    };
  });
}
