ALTER TABLE "team_group_members" ADD COLUMN "lead" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Group administrators, changing someone's role, and handing over a business (D-154).

-- Whether the signed-in person runs a group. Only while they're on the team.
CREATE FUNCTION private.leads_group(p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.team_group_members gm JOIN public.memberships m ON m.id = gm.membership_id
    WHERE gm.group_id = p_group_id AND gm.lead AND m.user_id = (SELECT auth.uid()) AND m.status = 'active'
  );
$$;--> statement-breakpoint
CREATE FUNCTION private.in_group(p_membership_id uuid, p_group_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.team_group_members gm WHERE gm.group_id = p_group_id AND gm.membership_id = p_membership_id);
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.leads_group(uuid), private.in_group(uuid, uuid) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.leads_group(uuid), private.in_group(uuid, uuid) TO authenticated;--> statement-breakpoint

-- Who runs a group is up to owners and administrators.
GRANT UPDATE ("lead") ON "public"."team_group_members" TO authenticated;--> statement-breakpoint
CREATE POLICY "managers choose who runs groups" ON "public"."team_group_members"
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])))
  WITH CHECK ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])));--> statement-breakpoint

-- What a group administrator can do: change the group's page, and add or take out people who don't run it.
CREATE POLICY "group administrators change their group" ON "public"."team_groups"
  FOR UPDATE TO authenticated USING ((SELECT private.leads_group(id))) WITH CHECK ((SELECT private.leads_group(id)));--> statement-breakpoint
CREATE POLICY "group administrators add people" ON "public"."team_group_members"
  FOR INSERT TO authenticated WITH CHECK (NOT lead AND (SELECT private.leads_group(group_id)));--> statement-breakpoint
CREATE POLICY "group administrators take people out" ON "public"."team_group_members"
  FOR DELETE TO authenticated USING (NOT lead AND (SELECT private.leads_group(group_id)));--> statement-breakpoint

-- And its event types, hosted by people in the group.
CREATE POLICY "group administrators add event types" ON "public"."booking_pages"
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.leads_group(group_id)));--> statement-breakpoint
CREATE POLICY "group administrators change event types" ON "public"."booking_pages"
  FOR UPDATE TO authenticated USING ((SELECT private.leads_group(group_id))) WITH CHECK ((SELECT private.leads_group(group_id)));--> statement-breakpoint

CREATE FUNCTION private.leads_event_type(p_booking_page_id uuid, p_membership_id uuid DEFAULT NULL)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.booking_pages p
    WHERE p.id = p_booking_page_id AND private.leads_group(p.group_id) AND (p_membership_id IS NULL OR private.in_group(p_membership_id, p.group_id))
  );
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.leads_event_type(uuid, uuid) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.leads_event_type(uuid, uuid) TO authenticated;--> statement-breakpoint
CREATE POLICY "group administrators add hosts from the group" ON "public"."booking_page_hosts"
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.leads_event_type(booking_page_id, membership_id)));--> statement-breakpoint
CREATE POLICY "group administrators remove hosts" ON "public"."booking_page_hosts"
  FOR DELETE TO authenticated USING ((SELECT private.leads_event_type(booking_page_id)));--> statement-breakpoint

-- Someone who doesn't run the business gives an event type only to themselves, or to someone in a group they run.
CREATE FUNCTION private.check_event_type_host()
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
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'You can''t give this event type to that person' USING ERRCODE = '42501';
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.check_event_type_host() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER booking_pages_check_host BEFORE INSERT OR UPDATE OF host_membership_id ON public.booking_pages
  FOR EACH ROW EXECUTE FUNCTION private.check_event_type_host();--> statement-breakpoint

-- Makes the hosts of a shared event type the ones given, all at once or not at all. The access rules above decide, because
-- it runs as whoever asks. Hosts who stay the same aren't touched.
CREATE FUNCTION public.set_event_type_hosts(p_booking_page_id uuid, p_hosts jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_business uuid;
BEGIN
  SELECT business_id INTO v_business FROM public.booking_pages WHERE id = p_booking_page_id;
  IF v_business IS NULL THEN
    RAISE EXCEPTION 'No such event type' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.booking_page_hosts h WHERE h.booking_page_id = p_booking_page_id AND NOT EXISTS (
    SELECT 1 FROM jsonb_to_recordset(p_hosts) AS n(membership_id uuid, pool smallint, priority smallint, hours jsonb, location_type public.location_type, location_detail text)
    WHERE n.membership_id = h.membership_id AND n.pool IS NOT DISTINCT FROM h.pool AND n.priority = h.priority
      AND NULLIF(n.hours, 'null'::jsonb) IS NOT DISTINCT FROM h.hours AND n.location_type IS NOT DISTINCT FROM h.location_type AND n.location_detail IS NOT DISTINCT FROM h.location_detail);
  INSERT INTO public.booking_page_hosts (booking_page_id, business_id, membership_id, pool, priority, hours, location_type, location_detail)
    SELECT p_booking_page_id, v_business, n.membership_id, n.pool, n.priority, NULLIF(n.hours, 'null'::jsonb), n.location_type, n.location_detail
    FROM jsonb_to_recordset(p_hosts) AS n(membership_id uuid, pool smallint, priority smallint, hours jsonb, location_type public.location_type, location_detail text)
    WHERE NOT EXISTS (SELECT 1 FROM public.booking_page_hosts h WHERE h.booking_page_id = p_booking_page_id AND h.membership_id = n.membership_id
      AND n.pool IS NOT DISTINCT FROM h.pool AND n.priority = h.priority AND NULLIF(n.hours, 'null'::jsonb) IS NOT DISTINCT FROM h.hours
      AND n.location_type IS NOT DISTINCT FROM h.location_type AND n.location_detail IS NOT DISTINCT FROM h.location_detail);
  -- Someone who may not remove hosts removes nobody, without an error.
  IF (SELECT count(*) FROM public.booking_page_hosts h WHERE h.booking_page_id = p_booking_page_id) <> jsonb_array_length(p_hosts) THEN
    RAISE EXCEPTION 'You can''t change who hosts this' USING ERRCODE = '42501';
  END IF;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_event_type_hosts(uuid, jsonb) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_event_type_hosts(uuid, jsonb) TO authenticated;--> statement-breakpoint

-- A business always has an owner. Handing it over makes the new owner one before the old one stops.
CREATE FUNCTION private.keep_an_owner()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM 1 FROM public.businesses WHERE id = OLD.business_id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM public.memberships m WHERE m.business_id = OLD.business_id AND m.role = 'owner' AND m.status = 'active') THEN
    RAISE EXCEPTION 'A business needs an owner' USING ERRCODE = '23514';
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_an_owner() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER memberships_keep_an_owner AFTER UPDATE OF role, status ON public.memberships
  FOR EACH ROW WHEN (OLD.role = 'owner' AND OLD.status = 'active' AND (NEW.role <> 'owner' OR NEW.status <> 'active'))
  EXECUTE FUNCTION private.keep_an_owner();
