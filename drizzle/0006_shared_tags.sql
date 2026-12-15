CREATE TYPE "public"."tag_category" AS ENUM('genres', 'moods', 'characteristics', 'instrumentation');--> statement-breakpoint
CREATE TYPE "public"."tag_source" AS ENUM('ai', 'personal');--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"category" "tag_category" NOT NULL,
	"name" text NOT NULL,
	CONSTRAINT "canonical_tag" UNIQUE("category","name"),
	CONSTRAINT "tag_category_id" UNIQUE("category","id"),
	CONSTRAINT "valid_tag_name" CHECK (length("tags"."name") between 1 and 80)
);
--> statement-breakpoint
CREATE TABLE "insight_tags" (
	"insight_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"source" "tag_source" NOT NULL,
	"field" text NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "insight_tag_assignment" UNIQUE("insight_id","source","field","tag_id"),
	CONSTRAINT "tag_field" CHECK ("insight_tags"."field" in ('genres','subgenres','moods','characteristics','instrumentation'))
);
--> statement-breakpoint
CREATE TABLE "tag_aliases" (
	"category" "tag_category" NOT NULL,
	"alias" text NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "category_alias" UNIQUE("category","alias")
);
--> statement-breakpoint
ALTER TABLE "album_insights" ADD COLUMN "revision" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "album_insights" ADD COLUMN "personal" jsonb;--> statement-breakpoint
ALTER TABLE "insight_tags" ADD CONSTRAINT "insight_tags_insight_id_album_insights_id_fk" FOREIGN KEY ("insight_id") REFERENCES "public"."album_insights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insight_tags" ADD CONSTRAINT "insight_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tag_aliases" ADD CONSTRAINT "tag_aliases_category_tag_id_tags_category_id_fk" FOREIGN KEY ("category","tag_id") REFERENCES "public"."tags"("category","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Only curated aliases are public suggestions. Other labels can come from private edits.
WITH seeds(category, name, aliases) AS (VALUES
  ('genres', 'shoegaze', ARRAY['shoe gaze','shoe-gaze']),
  ('genres', 'dream pop', ARRAY['dreampop','dream-pop']),
  ('genres', 'hip-hop', ARRAY['hip hop','hiphop']),
  ('genres', 'trip-hop', ARRAY['trip hop']),
  ('genres', 'rhythm and blues', ARRAY['r&b','rnb','rhythm & blues']),
  ('genres', 'synthpop', ARRAY['synth pop','synth-pop']),
  ('genres', 'post-punk', ARRAY['post punk']),
  ('instrumentation', 'synthesizer', ARRAY['synth','synthesiser']),
  ('instrumentation', 'saxophone', ARRAY['sax'])
), inserted AS (
  INSERT INTO tags(category, name) SELECT category::tag_category, name FROM seeds
  RETURNING id, category, name
)
INSERT INTO tag_aliases(category, alias, tag_id)
SELECT i.category, unnest(s.aliases), i.id FROM inserted i
JOIN seeds s ON i.category = s.category::tag_category AND i.name = s.name;
--> statement-breakpoint
-- Use the same resolver for existing data, generated interpretations and private edits.
CREATE FUNCTION sync_insight_tags() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  item record;
  resolved uuid;
BEGIN
  IF NEW.user_id IS NULL THEN RETURN NEW; END IF;
  DELETE FROM insight_tags WHERE insight_id = NEW.id;
  FOR item IN
    WITH inputs(source, payload) AS (
      VALUES ('ai'::tag_source, to_jsonb(NEW)), ('personal'::tag_source, NEW.personal)
    ), labels AS (
      SELECT source, field, ord, (CASE WHEN field = 'subgenres' THEN 'genres' ELSE field END)::tag_category AS category,
        trim(regexp_replace(lower(normalize(value #>> '{}', NFC)), '[[:space:]]+', ' ', 'g')) AS name
      FROM inputs CROSS JOIN unnest(ARRAY['genres','subgenres','moods','characteristics','instrumentation']) AS f(field)
      CROSS JOIN LATERAL jsonb_array_elements(payload -> field) WITH ORDINALITY AS entries(value, ord)
      WHERE jsonb_typeof(value) = 'string'
    )
    SELECT l.*, a.tag_id FROM labels l LEFT JOIN tag_aliases a ON a.category = l.category AND a.alias = l.name
    WHERE length(l.name) BETWEEN 1 AND 80
    ORDER BY l.category, l.name, l.ord
  LOOP
    resolved := item.tag_id;
    IF resolved IS NULL THEN
      INSERT INTO tags(category, name) VALUES (item.category, item.name)
        ON CONFLICT (category, name) DO NOTHING;
      SELECT id INTO STRICT resolved FROM tags WHERE category = item.category AND name = item.name;
    END IF;
    INSERT INTO insight_tags(insight_id, tag_id, source, field, position)
      VALUES (NEW.id, resolved, item.source, item.field, item.ord)
      ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER index_insight_tags AFTER INSERT OR UPDATE OF
  genres, subgenres, moods, instrumentation, characteristics, personal ON album_insights
  FOR EACH ROW EXECUTE FUNCTION sync_insight_tags();
--> statement-breakpoint
-- Fire the trigger for owned legacy rows without rewriting their original values.
UPDATE album_insights SET personal = NULL WHERE user_id IS NOT NULL;
