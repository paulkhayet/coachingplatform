ALTER TABLE "client_links" ALTER COLUMN "sessions" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "for_client_link" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "bookable_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_for_client_link" CHECK (not "booking_pages"."for_client_link" or ("booking_pages"."unlisted" and "booking_pages"."places" is null and "booking_pages"."archived_at" is null));--> statement-breakpoint

-- D-138: a client link has settings of its own instead of borrowing an event type's. Links made before this get a copy
-- of theirs, set to what they could do with it: nothing to pay or approve, one length, and 60 days ahead. One whose event
-- type was off couldn't be used, so it's turned off, which its host can see and undo.
DO $$
DECLARE
  link record;
  own uuid;
BEGIN
  FOR link IN
    SELECT l.id, l.minutes, l.booking_page_id, p.active FROM public.client_links l
    JOIN public.booking_pages p ON p.id = l.booking_page_id WHERE NOT p.for_client_link
  LOOP
    INSERT INTO public.booking_pages (business_id, host_membership_id, needs_everyone, slug, title, description, duration_minutes, location_type, location_detail,
      min_notice_minutes, window_days, buffer_before_minutes, buffer_after_minutes, max_per_day, refund_cutoff_hours, questions, ask_notes, allow_others,
      hours, reminders, reminder_note, active, unlisted, for_client_link)
    SELECT business_id, host_membership_id, needs_everyone, 'client-' || replace(gen_random_uuid()::text, '-', ''), title, description, coalesce(link.minutes, duration_minutes), location_type, location_detail,
      min_notice_minutes, 60, buffer_before_minutes, buffer_after_minutes, max_per_day, refund_cutoff_hours, questions, ask_notes, allow_others,
      hours, reminders, reminder_note, true, true, true
    FROM public.booking_pages WHERE id = link.booking_page_id
    RETURNING id INTO own;
    INSERT INTO public.booking_page_hosts (booking_page_id, membership_id, business_id)
      SELECT own, h.membership_id, h.business_id FROM public.booking_page_hosts h WHERE h.booking_page_id = link.booking_page_id;
    UPDATE public.client_links SET booking_page_id = own, ended_at = coalesce(ended_at, CASE WHEN link.active THEN NULL ELSE now() END) WHERE id = link.id;
    UPDATE public.bookings b SET booking_page_id = own
      WHERE b.client_link_id = link.id OR b.main_booking_id IN (SELECT m.id FROM public.bookings m WHERE m.client_link_id = link.id);
  END LOOP;
END;
$$;--> statement-breakpoint

DROP INDEX "client_links_page_idx";--> statement-breakpoint
CREATE UNIQUE INDEX "client_links_page_key" ON "client_links" USING btree ("booking_page_id");--> statement-breakpoint

-- They're about one client, so unlike event types, only the people who can change them can see them.
CREATE POLICY "client link settings are for whoever runs them" ON "public"."booking_pages"
  AS RESTRICTIVE FOR SELECT TO authenticated
  USING (NOT for_client_link OR (SELECT private.can_manage_booking_page(host_membership_id, business_id)));
