ALTER TABLE "albums" ALTER COLUMN "musicbrainz_release_group_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "provisional_owner" text;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "verify_after" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "verification_misses" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "albums" ADD CONSTRAINT "albums_provisional_owner_user_id_fk" FOREIGN KEY ("provisional_owner") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "private_album_owner" ON "albums" USING btree ("provisional_owner") WHERE "albums"."provisional_owner" is not null;--> statement-breakpoint
ALTER TABLE "albums" ADD CONSTRAINT "album_identity" CHECK (
    ("albums"."musicbrainz_release_group_id" is not null and "albums"."provisional_owner" is null and "albums"."verify_after" is null)
    or ("albums"."musicbrainz_release_group_id" is null and "albums"."provisional_owner" is not null
      and "albums"."verify_after" is not null and "albums"."artwork_status" = 'unknown')
  );