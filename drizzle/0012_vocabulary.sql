CREATE TABLE "vocabulary_aliases" (
	"category" "tag_category" NOT NULL,
	"alias" text NOT NULL,
	"vocabulary_key" text NOT NULL,
	"kind" text NOT NULL,
	"provenance" text NOT NULL,
	"active" boolean NOT NULL,
	CONSTRAINT "vocabulary_alias" UNIQUE("category","alias"),
	CONSTRAINT "valid_vocabulary_alias" CHECK (length("vocabulary_aliases"."alias") between 1 and 80
    and "vocabulary_aliases"."kind" in ('name','search-hint','untyped','curated','inline')
    and "vocabulary_aliases"."provenance" in ('musicbrainz','deeg-curated'))
);
--> statement-breakpoint
CREATE TABLE "vocabulary_versions" (
	"version" text PRIMARY KEY NOT NULL,
	"digest" text NOT NULL,
	"applied_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "vocabulary_digest" CHECK ("vocabulary_versions"."digest" ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "vocabulary_key" text;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "vocabulary_label" text;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "provenance" text;--> statement-breakpoint
ALTER TABLE "tags" ADD COLUMN "active" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "vocabulary_identity" UNIQUE("category","vocabulary_key");--> statement-breakpoint
ALTER TABLE "vocabulary_aliases" ADD CONSTRAINT "vocabulary_alias_target" FOREIGN KEY ("category","vocabulary_key") REFERENCES "public"."tags"("category","vocabulary_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "vocabulary_membership" CHECK ((
    "tags"."vocabulary_key" is null and "tags"."vocabulary_label" is null and "tags"."provenance" is null and not "tags"."active"
  ) or (
    "tags"."vocabulary_key" is not null and length("tags"."vocabulary_key") > 0
    and "tags"."vocabulary_label" is not null and length("tags"."vocabulary_label") between 1 and 80
    and "tags"."provenance" is not null and "tags"."provenance" in ('musicbrainz','deeg-curated')
  ));
