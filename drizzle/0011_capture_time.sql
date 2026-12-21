DROP INDEX "scan_history";--> statement-breakpoint
ALTER TABLE "scans" ADD COLUMN "captured_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "scan_timeline" ON "scans" USING btree ("user_id",coalesce("captured_at", "scanned_at"),"id") WHERE "scans"."status" = 'completed';