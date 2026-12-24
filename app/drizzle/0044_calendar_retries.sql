ALTER TABLE "bookings" ADD COLUMN "calendar_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "calendar_retry_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "bookings_calendar_retry_idx" ON "bookings" USING btree ("calendar_retry_at") WHERE "bookings"."calendar_retry_at" is not null;