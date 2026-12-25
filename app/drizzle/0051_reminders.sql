ALTER TABLE "booking_pages" ADD COLUMN "reminders" integer[];--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "reminder_note" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "reminder_minutes" integer;--> statement-breakpoint
CREATE INDEX "bookings_confirmed_starts_idx" ON "bookings" USING btree ("starts_at") WHERE "bookings"."status" = 'confirmed';--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_reminders" CHECK ("booking_pages"."reminders" is null or (cardinality("booking_pages"."reminders") <= 3 and array_position("booking_pages"."reminders", null) is null and 30 <= all ("booking_pages"."reminders") and 43200 >= all ("booking_pages"."reminders")));--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_reminder_note_length" CHECK (char_length("booking_pages"."reminder_note") between 1 and 500);