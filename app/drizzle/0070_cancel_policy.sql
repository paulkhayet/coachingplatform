ALTER TABLE "booking_pages" ADD COLUMN "cancel_policy" text;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cancel_policy" text;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_cancel_policy" CHECK (char_length("booking_pages"."cancel_policy") between 1 and 600);