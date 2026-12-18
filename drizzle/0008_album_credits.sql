CREATE TABLE "album_credits" (
	"album_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"source_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"name" text NOT NULL,
	"role_id" uuid NOT NULL,
	"instrument_id" uuid,
	"position" integer NOT NULL,
	CONSTRAINT "credit_identity" UNIQUE NULLS NOT DISTINCT("album_id","scope","source_id","artist_id","role_id","instrument_id"),
	CONSTRAINT "credit_scope" CHECK ("album_credits"."scope" in ('release','recording'))
);
--> statement-breakpoint
CREATE TABLE "album_works" (
	"album_id" uuid NOT NULL,
	"recording_id" uuid NOT NULL,
	"work_id" uuid NOT NULL,
	"title" text NOT NULL,
	CONSTRAINT "work_identity" UNIQUE("album_id","recording_id","work_id")
);
--> statement-breakpoint
CREATE TABLE "album_metadata_snapshots" (
	"album_id" uuid PRIMARY KEY NOT NULL,
	"group_id" uuid NOT NULL,
	"release_id" uuid,
	"generation" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text NOT NULL,
	"projection" jsonb,
	"attempted_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone,
	"retry_at" timestamp with time zone NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "snapshot_status" CHECK ("album_metadata_snapshots"."status" in ('pending','complete','empty','failed','ambiguous')),
	CONSTRAINT "snapshot_release" CHECK (("album_metadata_snapshots"."release_id" is null) = ("album_metadata_snapshots"."projection" is null))
);
--> statement-breakpoint
ALTER TABLE "album_credits" ADD CONSTRAINT "album_credits_album_id_album_metadata_snapshots_album_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."album_metadata_snapshots"("album_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_works" ADD CONSTRAINT "album_works_album_id_album_metadata_snapshots_album_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."album_metadata_snapshots"("album_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_metadata_snapshots" ADD CONSTRAINT "album_metadata_snapshots_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "credits_by_artist" ON "album_credits" USING btree ("artist_id","role_id","album_id");--> statement-breakpoint
CREATE INDEX "albums_by_work" ON "album_works" USING btree ("work_id","album_id");