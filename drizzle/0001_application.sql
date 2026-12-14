CREATE TYPE "public"."billing_mode" AS ENUM('byok', 'hosted');--> statement-breakpoint
CREATE TYPE "public"."link_type" AS ENUM('direct', 'search');--> statement-breakpoint
CREATE TYPE "public"."ai_operation" AS ENUM('identify', 'enrich', 'validate');--> statement-breakpoint
CREATE TYPE "public"."platform" AS ENUM('spotify', 'youtube', 'bandcamp');--> statement-breakpoint
CREATE TYPE "public"."ai_provider" AS ENUM('openai', 'gemini');--> statement-breakpoint
CREATE TYPE "public"."scan_status" AS ENUM('pending', 'identifying', 'verifying', 'needs_confirmation', 'enriching', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."usage_status" AS ENUM('reserved', 'succeeded', 'failed', 'unknown');--> statement-breakpoint
CREATE TABLE "ai_credentials" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"ciphertext" text NOT NULL,
	"nonce" text NOT NULL,
	"auth_tag" text NOT NULL,
	"key_version" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_credentials_user_id_provider_unique" UNIQUE("user_id","provider"),
	CONSTRAINT "positive_key_version" CHECK ("ai_credentials"."key_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "ai_usage" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"scan_id" uuid,
	"request_id" uuid NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"model" text NOT NULL,
	"billing_mode" "billing_mode" NOT NULL,
	"operation" "ai_operation" NOT NULL,
	"status" "usage_status" NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"estimated_cost" numeric,
	"currency" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ai_usage_request_id_unique" UNIQUE("request_id"),
	CONSTRAINT "nonnegative_usage" CHECK ("ai_usage"."input_tokens" >= 0 and "ai_usage"."output_tokens" >= 0 and "ai_usage"."estimated_cost" >= 0 and "ai_usage"."estimated_cost" < 'Infinity'::numeric)
);
--> statement-breakpoint
CREATE TABLE "album_insights" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"album_id" uuid NOT NULL,
	"summary" text NOT NULL,
	"context" text,
	"genres" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"subgenres" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"moods" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"instrumentation" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"characteristics" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "insight_version" UNIQUE("album_id","provider","model","prompt_version"),
	CONSTRAINT "genres_array" CHECK (jsonb_typeof("album_insights"."genres") = 'array'),
	CONSTRAINT "subgenres_array" CHECK (jsonb_typeof("album_insights"."subgenres") = 'array'),
	CONSTRAINT "moods_array" CHECK (jsonb_typeof("album_insights"."moods") = 'array'),
	CONSTRAINT "instrumentation_array" CHECK (jsonb_typeof("album_insights"."instrumentation") = 'array'),
	CONSTRAINT "characteristics_array" CHECK (jsonb_typeof("album_insights"."characteristics") = 'array')
);
--> statement-breakpoint
CREATE TABLE "album_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"album_id" uuid NOT NULL,
	"platform" "platform" NOT NULL,
	"url" text NOT NULL,
	"link_type" "link_type" NOT NULL,
	"source" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "album_links_album_id_platform_unique" UNIQUE("album_id","platform")
);
--> statement-breakpoint
CREATE TABLE "albums" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"musicbrainz_release_group_id" uuid NOT NULL,
	"title" text NOT NULL,
	"artist_credit" text NOT NULL,
	"first_release_date" text,
	"metadata" jsonb NOT NULL,
	"provenance" jsonb NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "albums_musicbrainz_release_group_id_unique" UNIQUE("musicbrainz_release_group_id")
);
--> statement-breakpoint
CREATE TABLE "bookmarks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"album_id" uuid NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bookmarks_user_id_album_id_unique" UNIQUE("user_id","album_id")
);
--> statement-breakpoint
CREATE TABLE "scans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"album_id" uuid,
	"status" "scan_status" NOT NULL,
	"candidates" jsonb,
	"error_code" text,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"scanned_at" timestamp with time zone,
	CONSTRAINT "scans_user_id_idempotency_key_unique" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "scans_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "confirmed_album" CHECK ("scans"."scanned_at" is null or "scans"."album_id" is not null),
	CONSTRAINT "completed_scan" CHECK ("scans"."status" <> 'completed' or "scans"."scanned_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"preferred_provider" "ai_provider",
	"billing_mode" "billing_mode",
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ai_credentials" ADD CONSTRAINT "ai_credentials_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "usage_scan_owner" FOREIGN KEY ("user_id","scan_id") REFERENCES "public"."scans"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_insights" ADD CONSTRAINT "album_insights_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_links" ADD CONSTRAINT "album_links_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scans" ADD CONSTRAINT "scans_album_id_albums_id_fk" FOREIGN KEY ("album_id") REFERENCES "public"."albums"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "usage_quota" ON "ai_usage" USING btree ("user_id","billing_mode","created_at","status");--> statement-breakpoint
CREATE INDEX "insight_latest" ON "album_insights" USING btree ("album_id","created_at","id");--> statement-breakpoint
CREATE INDEX "bookmark_history" ON "bookmarks" USING btree ("user_id","saved_at","id");--> statement-breakpoint
CREATE INDEX "scan_history" ON "scans" USING btree ("user_id","scanned_at","id");