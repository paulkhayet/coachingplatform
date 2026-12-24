ALTER TABLE "booking_pages" ADD COLUMN "archived_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "cancellation_note" text;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_archived_off" CHECK ("booking_pages"."archived_at" is null or not "booking_pages"."active");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_cancellation_note" CHECK ("bookings"."cancellation_note" is null or ("bookings"."status" = 'cancelled' and char_length("bookings"."cancellation_note") between 1 and 500));