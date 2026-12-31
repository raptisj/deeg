ALTER TABLE "shops" ADD COLUMN "latitude" double precision;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "longitude" double precision;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "location_source" text;--> statement-breakpoint
ALTER TABLE "shops" ADD COLUMN "location_verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "shops" ADD CONSTRAINT "shops_verified_location" CHECK (
    ("shops"."latitude" is null and "shops"."longitude" is null
      and "shops"."location_source" is null and "shops"."location_verified_at" is null)
    or ("shops"."latitude" is not null and "shops"."longitude" is not null
      and "shops"."location_source" is not null and "shops"."location_verified_at" is not null
      and "shops"."latitude" between -90 and 90 and "shops"."longitude" between -180 and 180
      and ("shops"."latitude" <> 0 or "shops"."longitude" <> 0)
      and "shops"."location_source" in ('openstreetmap', 'official_website', 'manual')));