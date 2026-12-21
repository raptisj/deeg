CREATE TABLE "insight_vocabulary" (
	"insight_id" uuid PRIMARY KEY NOT NULL,
	"revision" uuid NOT NULL,
	"version" text NOT NULL,
	"ai" jsonb NOT NULL,
	"personal" jsonb,
	"genre_override" text NOT NULL,
	CONSTRAINT "vocabulary_projection" CHECK (jsonb_typeof("insight_vocabulary"."ai") = 'object'
    and ("insight_vocabulary"."personal" is null or jsonb_typeof("insight_vocabulary"."personal") = 'object')
    and "insight_vocabulary"."genre_override" in ('none', 'changed', 'cleared', 'review'))
);
--> statement-breakpoint
ALTER TABLE "insight_vocabulary" ADD CONSTRAINT "insight_vocabulary_insight_id_album_insights_id_fk" FOREIGN KEY ("insight_id") REFERENCES "public"."album_insights"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "insight_vocabulary" ADD CONSTRAINT "insight_vocabulary_version_vocabulary_versions_version_fk" FOREIGN KEY ("version") REFERENCES "public"."vocabulary_versions"("version") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
-- Invalidate without rewriting source data or altering the legacy index trigger.
CREATE FUNCTION invalidate_insight_vocabulary() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM public.insight_vocabulary WHERE insight_id = OLD.id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER invalidate_insight_vocabulary AFTER UPDATE OF
  revision, user_id, genres, subgenres, moods, instrumentation, characteristics, personal ON album_insights
  FOR EACH ROW EXECUTE FUNCTION invalidate_insight_vocabulary();
