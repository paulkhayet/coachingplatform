ALTER TABLE "bookings" ADD COLUMN "zoom_attempts" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "zoom_retry_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "bookings_zoom_retry_idx" ON "bookings" USING btree ("zoom_retry_at") WHERE "bookings"."zoom_retry_at" is not null;--> statement-breakpoint

-- D-109: a group session that ends because its last guest left is due to be removed from Zoom too, not only from
-- Google Calendar. Otherwise the same as in 0049. Replacing a function keeps who can run it.
CREATE OR REPLACE FUNCTION private.settle_session()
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
      calendar_retry_at = CASE WHEN google_event_id IS NULL THEN calendar_retry_at ELSE now() END,
      zoom_retry_at = CASE WHEN zoom_meeting_id IS NULL THEN zoom_retry_at ELSE now() END
      WHERE id = session.id;
  END IF;
  RETURN NULL;
END;
$$;
