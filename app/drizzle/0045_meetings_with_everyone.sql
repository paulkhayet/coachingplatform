ALTER TABLE "booking_pages" ADD COLUMN "needs_everyone" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "main_booking_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_main_booking_id_bookings_id_fk" FOREIGN KEY ("main_booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_main_idx" ON "bookings" USING btree ("main_booking_id") WHERE "bookings"."main_booking_id" is not null;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_needs_everyone" CHECK (not "booking_pages"."needs_everyone" or "booking_pages"."host_membership_id" is null);--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_extra_host" CHECK ("bookings"."main_booking_id" is null or ("bookings"."main_booking_id" <> "bookings"."id" and "bookings"."coaching_client_id" is null and "bookings"."price_cents" is null and "bookings"."payment_status" = 'not_required'));--> statement-breakpoint

-- D-095: a meeting several people host has a main booking and one row per extra host. Whatever moves, cancels,
-- confirms or expires the main booking does the same to the others, in the same statement: if one of them is busy
-- at the new time, bookings_no_overlap refuses the whole change.
CREATE FUNCTION private.sync_extra_hosts()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.bookings SET
    status = NEW.status,
    starts_at = NEW.starts_at,
    ends_at = NEW.ends_at,
    hold_expires_at = NEW.hold_expires_at,
    location_detail = NEW.location_detail,
    cancelled_by = NEW.cancelled_by,
    cancelled_at = NEW.cancelled_at,
    cancellation_note = NEW.cancellation_note
  WHERE main_booking_id = NEW.id;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.sync_extra_hosts() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER sync_extra_hosts
  AFTER UPDATE OF status, starts_at, ends_at, hold_expires_at, location_detail, cancelled_by, cancelled_at, cancellation_note ON public.bookings
  FOR EACH ROW
  WHEN (NEW.main_booking_id IS NULL AND (OLD.status, OLD.starts_at, OLD.ends_at, OLD.hold_expires_at, OLD.location_detail, OLD.cancelled_by, OLD.cancelled_at, OLD.cancellation_note)
    IS DISTINCT FROM (NEW.status, NEW.starts_at, NEW.ends_at, NEW.hold_expires_at, NEW.location_detail, NEW.cancelled_by, NEW.cancelled_at, NEW.cancellation_note))
  EXECUTE FUNCTION private.sync_extra_hosts();
