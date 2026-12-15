ALTER TABLE "albums" ADD COLUMN "artwork_source" text;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "artwork_url" text;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "artwork_status" text DEFAULT 'unknown' NOT NULL;--> statement-breakpoint
ALTER TABLE "albums" ADD COLUMN "artwork_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "albums" ADD CONSTRAINT "album_artwork_state" CHECK (
    ("albums"."artwork_status" in ('unknown', 'suppressed') and "albums"."artwork_source" is null
      and "albums"."artwork_url" is null and "albums"."artwork_checked_at" is null)
    or ("albums"."artwork_source" is not distinct from 'cover-art-archive' and "albums"."artwork_checked_at" is not null
      and (("albums"."artwork_status" = 'missing' and "albums"."artwork_url" is null)
        or ("albums"."artwork_status" = 'available' and "albums"."artwork_url" is not null
          and "albums"."artwork_url" = 'https://coverartarchive.org/release-group/' || "albums"."musicbrainz_release_group_id"::text || '/front-500')))
  );