CREATE TYPE "public"."library_status" AS ENUM('want', 'have');--> statement-breakpoint
ALTER TABLE "bookmarks" RENAME TO "library_items";--> statement-breakpoint
ALTER TABLE "library_items" RENAME CONSTRAINT "bookmarks_pkey" TO "library_items_pkey";--> statement-breakpoint
ALTER TABLE "library_items" RENAME CONSTRAINT "bookmarks_user_id_album_id_unique" TO "library_items_user_id_album_id_unique";--> statement-breakpoint
ALTER TABLE "library_items" RENAME CONSTRAINT "bookmarks_user_id_user_id_fk" TO "library_items_user_id_user_id_fk";--> statement-breakpoint
ALTER TABLE "library_items" RENAME CONSTRAINT "bookmarks_album_id_albums_id_fk" TO "library_items_album_id_albums_id_fk";--> statement-breakpoint
ALTER INDEX "bookmark_history" RENAME TO "library_history";--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "status" "library_status" DEFAULT 'want' NOT NULL;--> statement-breakpoint
ALTER TABLE "library_items" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
-- Keep the previous application working during rolling deployments.
CREATE VIEW "bookmarks" WITH (security_invoker = true) AS
  SELECT id, user_id, album_id, saved_at FROM library_items;
