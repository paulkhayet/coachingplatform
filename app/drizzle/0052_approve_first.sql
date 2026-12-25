ALTER TABLE "bookings" DROP CONSTRAINT "bookings_status";--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "needs_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "needs_approval" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "lapse_told_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "bookings_lapsed_requests_idx" ON "bookings" USING btree ("hold_expires_at") WHERE "bookings"."status" = 'expired' and "bookings"."needs_approval" and "bookings"."lapse_told_at" is null and "bookings"."main_booking_id" is null;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_needs_approval" CHECK (not "booking_pages"."needs_approval" or "booking_pages"."places" is null);--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_request" CHECK ("bookings"."status" <> 'requested' or ("bookings"."needs_approval" and "bookings"."hold_expires_at" is not null and "bookings"."places" is null and "bookings"."session_id" is null and "bookings"."coaching_client_id" is null));--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_status" CHECK ("bookings"."status" in ('requested', 'pending_payment', 'confirmed', 'cancelled', 'expired'));--> statement-breakpoint

-- D-105: a guest's request holds its time as strictly as a booking does, so nobody else can be given it while the
-- host decides. The double-booking rule is otherwise the same.
ALTER TABLE "public"."bookings" DROP CONSTRAINT "bookings_no_overlap";--> statement-breakpoint
ALTER TABLE "public"."bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist ("host_user_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
  WHERE ("status" IN ('confirmed', 'pending_payment', 'requested') AND "session_id" IS NULL);
