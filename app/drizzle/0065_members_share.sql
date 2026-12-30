CREATE TABLE "booking_page_access" (
	"booking_page_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"can_edit" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_page_access_booking_page_id_membership_id_pk" PRIMARY KEY("booking_page_id","membership_id")
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "members_share" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_page_access" ADD CONSTRAINT "booking_page_access_page_fk" FOREIGN KEY ("booking_page_id","business_id") REFERENCES "public"."booking_pages"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_page_access" ADD CONSTRAINT "booking_page_access_membership_fk" FOREIGN KEY ("membership_id","business_id") REFERENCES "public"."memberships"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_page_access_membership_idx" ON "booking_page_access" USING btree ("membership_id");--> statement-breakpoint
CREATE INDEX "booking_page_access_business_idx" ON "booking_page_access" USING btree ("business_id");--> statement-breakpoint
-- Members set up event types their colleagues host too, unless the owner turns that off (D-155).

ALTER TABLE "public"."booking_page_access" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."booking_page_access" FROM anon;--> statement-breakpoint
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON "public"."booking_page_access" FROM authenticated;--> statement-breakpoint
GRANT SELECT ON "public"."booking_page_access" TO authenticated;--> statement-breakpoint
CREATE POLICY "members read who has access" ON "public"."booking_page_access"
  FOR SELECT TO authenticated USING ((SELECT private.is_member(business_id)));--> statement-breakpoint
-- Row-level security on businesses keeps this to the owner.
GRANT UPDATE ("members_share") ON "public"."businesses" TO authenticated;--> statement-breakpoint

-- Whether the signed-in person can set up shared event types here as a member of the team.
CREATE FUNCTION private.can_share(p_business_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.memberships m JOIN public.businesses b ON b.id = m.business_id
    WHERE m.business_id = p_business_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active' AND b.kind = 'business' AND b.members_share
  );
$$;--> statement-breakpoint

-- Whether they've been let into this one event type to change it.
CREATE FUNCTION private.edits_event_type(p_booking_page_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.booking_page_access a JOIN public.memberships m ON m.id = a.membership_id
    WHERE a.booking_page_id = p_booking_page_id AND a.can_edit AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
  );
$$;--> statement-breakpoint

-- Whether they're its one host. In a policy's check this still sees the event type as it was before the change.
CREATE FUNCTION private.hosts_event_type(p_booking_page_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.booking_pages p JOIN public.memberships m ON m.id = p.host_membership_id
    WHERE p.id = p_booking_page_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
  );
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.can_share(uuid), private.edits_event_type(uuid), private.hosts_event_type(uuid) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.can_share(uuid), private.edits_event_type(uuid), private.hosts_event_type(uuid) TO authenticated;--> statement-breakpoint

CREATE POLICY "members add shared event types" ON "public"."booking_pages"
  FOR INSERT TO authenticated WITH CHECK (host_membership_id IS NULL AND NOT for_client_link AND (SELECT private.can_share(business_id)));--> statement-breakpoint
CREATE POLICY "members share event types they host" ON "public"."booking_pages"
  FOR UPDATE TO authenticated USING ((SELECT private.hosts_event_type(id)))
  WITH CHECK (host_membership_id IS NULL AND NOT for_client_link AND (SELECT private.can_share(business_id)) AND (SELECT private.hosts_event_type(id)));--> statement-breakpoint
CREATE POLICY "editors change event types" ON "public"."booking_pages"
  FOR UPDATE TO authenticated USING ((SELECT private.edits_event_type(id))) WITH CHECK ((SELECT private.edits_event_type(id)));--> statement-breakpoint
CREATE POLICY "editors add hosts" ON "public"."booking_page_hosts"
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.edits_event_type(booking_page_id)));--> statement-breakpoint
CREATE POLICY "editors remove hosts" ON "public"."booking_page_hosts"
  FOR DELETE TO authenticated USING ((SELECT private.edits_event_type(booking_page_id)));--> statement-breakpoint

-- As before, and someone who can change an event type chooses who hosts it.
CREATE OR REPLACE FUNCTION private.check_event_type_host()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.host_membership_id IS NULL OR (SELECT auth.uid()) IS NULL
    OR (TG_OP = 'UPDATE' AND NEW.host_membership_id IS NOT DISTINCT FROM OLD.host_membership_id)
    OR private.can_manage_booking_page(NEW.host_membership_id, NEW.business_id)
    OR (private.leads_group(NEW.group_id) AND private.in_group(NEW.host_membership_id, NEW.group_id))
    OR (TG_OP = 'UPDATE' AND private.edits_event_type(NEW.id))
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'You can''t give this event type to that person' USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint

-- Whoever sets up a shared event type, or shares one of their own, can go on changing it. Turning the setting off later
-- doesn't take that away. Owners and administrators can change everything anyway.
CREATE FUNCTION private.keep_maker_in()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_maker uuid;
BEGIN
  SELECT m.id INTO v_maker FROM public.memberships m
    WHERE m.business_id = NEW.business_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active' AND m.role = 'coach';
  IF v_maker IS NULL OR NOT private.can_share(NEW.business_id) OR (TG_OP = 'UPDATE' AND OLD.host_membership_id IS DISTINCT FROM v_maker) THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.booking_page_access (booking_page_id, membership_id, business_id, can_edit) VALUES (NEW.id, v_maker, NEW.business_id, true)
    ON CONFLICT (booking_page_id, membership_id) DO UPDATE SET can_edit = true;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_maker_in() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER booking_pages_keep_maker_in AFTER INSERT OR UPDATE OF host_membership_id ON public.booking_pages
  FOR EACH ROW WHEN (NEW.host_membership_id IS NULL AND NOT NEW.for_client_link) EXECUTE FUNCTION private.keep_maker_in();--> statement-breakpoint

-- Someone who leaves the team loses what they were let into, as with groups.
CREATE FUNCTION private.leave_event_types()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.booking_page_access WHERE membership_id = NEW.id;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.leave_event_types() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER memberships_leave_event_types AFTER UPDATE OF status ON public.memberships
  FOR EACH ROW WHEN (OLD.status = 'active' AND NEW.status <> 'active') EXECUTE FUNCTION private.leave_event_types();
