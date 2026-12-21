CREATE TABLE "album_genres" (
	"album_id" uuid NOT NULL,
	"genre_id" uuid NOT NULL,
	"support" integer NOT NULL,
	"source" text DEFAULT 'musicbrainz' NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "album_genre_identity" UNIQUE("album_id","genre_id"),
	CONSTRAINT "album_genre_source" CHECK ("album_genres"."source" = 'musicbrainz')
);
--> statement-breakpoint
ALTER TABLE "album_insights" ADD COLUMN "genre_override" boolean;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "genres_fetched_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "album_genres" ADD CONSTRAINT "album_genres_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE cascade ON UPDATE no action;