ALTER TABLE "bookings" DROP CONSTRAINT "bookings_guest_email_length";--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "places" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "places" integer;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_session_id_bookings_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_session_idx" ON "bookings" USING btree ("session_id") WHERE "bookings"."session_id" is not null;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_places" CHECK ("booking_pages"."places" is null or ("booking_pages"."places" between 2 and 50 and "booking_pages"."lengths" = '[]'::jsonb));--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_session" CHECK ("bookings"."places" is null or ("bookings"."places" between 2 and 50 and "bookings"."session_id" is null and "bookings"."main_booking_id" is null and "bookings"."coaching_client_id" is null and "bookings"."guest_email" is null and "bookings"."price_cents" is null and "bookings"."payment_status" = 'not_required'));--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_place" CHECK ("bookings"."session_id" is null or ("bookings"."session_id" <> "bookings"."id" and "bookings"."main_booking_id" is null and "bookings"."coaching_client_id" is null));--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_guest_email_length" CHECK (("bookings"."guest_email" is null and ("bookings"."coaching_client_id" is not null or "bookings"."places" is not null or "bookings"."main_booking_id" is not null)) or ("bookings"."guest_email" is not null and char_length("bookings"."guest_email") between 3 and 254));--> statement-breakpoint

-- D-102: the double-booking rule is unchanged for every ordinary booking, and covers a group session's own row the
-- same way. Only the places inside a session are left out: they share the time their session already holds.
ALTER TABLE "public"."bookings" DROP CONSTRAINT "bookings_no_overlap";--> statement-breakpoint
ALTER TABLE "public"."bookings" ADD CONSTRAINT "bookings_no_overlap"
  EXCLUDE USING gist ("host_user_id" WITH =, tstzrange("starts_at", "ends_at", '[)') WITH &&)
  WHERE ("status" IN ('confirmed', 'pending_payment') AND "session_id" IS NULL);--> statement-breakpoint

-- A place always has its session's host, time and link, so it can't be used to get around the rule above. Locking
-- the session makes guests who book at the same moment go one at a time, so the last place can't be taken twice.
-- Both refusals look like a double booking to whoever asked, because that's what they are.
CREATE FUNCTION private.check_place()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  session public.bookings;
  taken integer;
BEGIN
  SELECT * INTO session FROM public.bookings WHERE id = NEW.session_id FOR UPDATE;
  IF session.id IS NULL OR session.places IS NULL THEN
    RAISE EXCEPTION 'A place needs a group session' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.business_id := session.business_id;
    NEW.booking_page_id := session.booking_page_id;
  END IF;
  NEW.host_membership_id := session.host_membership_id;
  NEW.host_user_id := session.host_user_id;
  NEW.starts_at := session.starts_at;
  NEW.ends_at := session.ends_at;
  NEW.location_type := session.location_type;
  NEW.location_detail := session.location_detail;
  IF NEW.status IN ('confirmed', 'pending_payment') AND (TG_OP = 'INSERT' OR OLD.status NOT IN ('confirmed', 'pending_payment') OR OLD.session_id IS DISTINCT FROM NEW.session_id) THEN
    IF session.status NOT IN ('confirmed', 'pending_payment') THEN
      RAISE EXCEPTION 'This group session is not on any more' USING ERRCODE = 'exclusion_violation';
    END IF;
    SELECT count(*) INTO taken FROM public.bookings
      WHERE session_id = NEW.session_id AND id <> NEW.id AND status IN ('confirmed', 'pending_payment');
    IF taken >= session.places THEN
      RAISE EXCEPTION 'This group session is full' USING ERRCODE = 'exclusion_violation';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.check_place() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER check_place
  BEFORE INSERT OR UPDATE OF session_id, status, host_membership_id, host_user_id, starts_at, ends_at, location_type, location_detail ON public.bookings
  FOR EACH ROW WHEN (NEW.session_id IS NOT NULL)
  EXECUTE FUNCTION private.check_place();--> statement-breakpoint

-- A session is on while anyone has a place, and held while its only guests are still paying. When the last place
-- goes, so does the session, and its host's time is free again. If Google Calendar has it, it's due to be removed.
CREATE FUNCTION private.settle_session()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  session public.bookings;
  coming integer;
  held_until timestamptz;
BEGIN
  SELECT * INTO session FROM public.bookings WHERE id = NEW.session_id FOR UPDATE;
  IF session.status IS NULL OR session.status NOT IN ('confirmed', 'pending_payment') THEN
    RETURN NULL;
  END IF;
  SELECT count(*) FILTER (WHERE status = 'confirmed'), max(hold_expires_at) FILTER (WHERE status = 'pending_payment')
    INTO coming, held_until FROM public.bookings WHERE session_id = NEW.session_id;
  IF coming > 0 THEN
    UPDATE public.bookings SET status = 'confirmed', hold_expires_at = NULL
      WHERE id = session.id AND (status <> 'confirmed' OR hold_expires_at IS NOT NULL);
  ELSIF held_until IS NOT NULL THEN
    UPDATE public.bookings SET status = 'pending_payment', hold_expires_at = held_until
      WHERE id = session.id AND (status <> 'pending_payment' OR hold_expires_at IS DISTINCT FROM held_until);
  ELSE
    UPDATE public.bookings SET
      status = CASE WHEN session.status = 'pending_payment' THEN 'expired' ELSE 'cancelled' END,
      cancelled_by = NEW.cancelled_by,
      cancelled_at = NEW.cancelled_at,
      calendar_retry_at = CASE WHEN google_event_id IS NULL THEN calendar_retry_at ELSE now() END
      WHERE id = session.id;
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.settle_session() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER settle_session
  AFTER INSERT OR UPDATE OF status, hold_expires_at ON public.bookings
  FOR EACH ROW WHEN (NEW.session_id IS NOT NULL)
  EXECUTE FUNCTION private.settle_session();--> statement-breakpoint

-- Whatever changes the session's host, time or link does the same to its places, in the same statement.
CREATE FUNCTION private.sync_places()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.bookings SET
    host_membership_id = NEW.host_membership_id,
    host_user_id = NEW.host_user_id,
    starts_at = NEW.starts_at,
    ends_at = NEW.ends_at,
    location_type = NEW.location_type,
    location_detail = NEW.location_detail,
    refund_cutoff_hours = NEW.refund_cutoff_hours
  WHERE session_id = NEW.id;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.sync_places() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER sync_places
  AFTER UPDATE OF host_membership_id, host_user_id, starts_at, ends_at, location_type, location_detail, refund_cutoff_hours ON public.bookings
  FOR EACH ROW
  WHEN (NEW.places IS NOT NULL AND (OLD.host_membership_id, OLD.host_user_id, OLD.starts_at, OLD.ends_at, OLD.location_type, OLD.location_detail, OLD.refund_cutoff_hours)
    IS DISTINCT FROM (NEW.host_membership_id, NEW.host_user_id, NEW.starts_at, NEW.ends_at, NEW.location_type, NEW.location_detail, NEW.refund_cutoff_hours))
  EXECUTE FUNCTION private.sync_places();
