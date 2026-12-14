ALTER TABLE "album_insights" DROP CONSTRAINT "insight_version";--> statement-breakpoint
ALTER TABLE "album_insights" ADD COLUMN "user_id" text;--> statement-breakpoint
ALTER TABLE "album_insights" ADD CONSTRAINT "album_insights_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "album_insights" ADD CONSTRAINT "owner_insight_version" UNIQUE("user_id","album_id","provider","model","prompt_version");