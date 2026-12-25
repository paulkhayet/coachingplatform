ALTER TABLE "booking_pages" ADD COLUMN "allow_others" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "other_guests" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_other_guests_limit" CHECK (cardinality("bookings"."other_guests") <= 10);