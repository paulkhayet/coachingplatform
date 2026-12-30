CREATE TABLE "contact_notes" (
	"business_id" uuid NOT NULL,
	"guest_email" text NOT NULL,
	"note" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contact_notes_business_id_guest_email_pk" PRIMARY KEY("business_id","guest_email"),
	CONSTRAINT "contact_notes_email" CHECK ("contact_notes"."guest_email" = lower("contact_notes"."guest_email")),
	CONSTRAINT "contact_notes_note" CHECK (char_length("contact_notes"."note") between 1 and 5000)
);
--> statement-breakpoint
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contact_notes" ADD CONSTRAINT "contact_notes_updated_by_profiles_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contact_notes_updated_by_idx" ON "contact_notes" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "bookings_guest_idx" ON "bookings" USING btree ("business_id",lower("guest_email")) WHERE "bookings"."guest_email" is not null;--> statement-breakpoint
-- Notes go with the guest's bookings: whoever can see one of those can read and change them, and nobody else can.
ALTER TABLE public.contact_notes ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON public.contact_notes FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON public.contact_notes TO authenticated;--> statement-breakpoint
CREATE POLICY "people who see their bookings use a guest's notes" ON public.contact_notes
  FOR ALL TO authenticated
  USING (
    (SELECT private.is_member(business_id)) AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.business_id = contact_notes.business_id AND lower(b.guest_email) = contact_notes.guest_email
    )
  )
  WITH CHECK (
    updated_by = (SELECT auth.uid()) AND (SELECT private.is_member(business_id)) AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.business_id = contact_notes.business_id AND lower(b.guest_email) = contact_notes.guest_email
    )
  );--> statement-breakpoint

-- Everyone who has booked with a business (D-169), one row each. It runs as whoever asks, so row-level security on
-- bookings decides who's in it. The id is their latest booking's, which stands for them in a link.
CREATE FUNCTION public.contacts(p_business uuid)
RETURNS TABLE (id uuid, guest_name text, guest_email text, guest_phone text, booked integer, next_at timestamptz, last_at timestamptz, latest_at timestamptz)
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT
    (array_agg(b.id ORDER BY b.created_at DESC, b.id))[1],
    (array_agg(b.guest_name ORDER BY b.created_at DESC, b.id))[1],
    lower(b.guest_email),
    (array_agg(b.guest_phone ORDER BY b.created_at DESC, b.id) FILTER (WHERE b.guest_phone IS NOT NULL))[1],
    count(*) FILTER (WHERE b.status = 'confirmed')::integer,
    min(b.starts_at) FILTER (WHERE b.status = 'confirmed' AND b.ends_at > now()),
    max(b.starts_at) FILTER (WHERE b.status = 'confirmed' AND b.ends_at <= now()),
    max(b.created_at)
  FROM public.bookings b
  WHERE b.business_id = p_business AND b.guest_email IS NOT NULL AND b.main_booking_id IS NULL AND b.coaching_client_id IS NULL
    AND (b.status IN ('confirmed', 'cancelled') OR b.needs_approval)
  GROUP BY lower(b.guest_email)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.contacts(uuid) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.contacts(uuid) TO authenticated;--> statement-breakpoint

-- Everything booked by whoever made this booking, with the same business.
CREATE FUNCTION public.contact_bookings(p_booking uuid)
RETURNS SETOF public.bookings
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
  SELECT b.*
  FROM public.bookings one
  JOIN public.bookings b ON b.business_id = one.business_id AND lower(b.guest_email) = lower(one.guest_email)
  WHERE one.id = p_booking AND b.main_booking_id IS NULL AND b.coaching_client_id IS NULL
    AND (b.status IN ('confirmed', 'cancelled') OR b.needs_approval)
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.contact_bookings(uuid) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.contact_bookings(uuid) TO authenticated;
