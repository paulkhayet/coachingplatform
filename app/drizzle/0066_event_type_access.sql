-- Letting a colleague see how one event type is doing, or change it (D-156).

-- Who can let others in: owners and administrators, anyone who's been let in to change it, and its one host while members
-- can share theirs. Group administrators run it only as part of the group, so they can't.
CREATE FUNCTION private.gives_access(p_booking_page_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.booking_pages p JOIN public.businesses b ON b.id = p.business_id
    WHERE p.id = p_booking_page_id AND b.kind = 'business' AND NOT p.for_client_link AND (
      private.has_role(p.business_id, ARRAY['owner', 'admin']::public.member_role[])
      OR private.edits_event_type(p.id)
      OR (private.can_share(p.business_id) AND private.hosts_event_type(p.id))
    )
  );
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.gives_access(uuid) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.gives_access(uuid) TO authenticated;--> statement-breakpoint

GRANT INSERT, DELETE ON "public"."booking_page_access" TO authenticated;--> statement-breakpoint
GRANT UPDATE ("can_edit") ON "public"."booking_page_access" TO authenticated;--> statement-breakpoint
CREATE POLICY "people who can change an event type let others in" ON "public"."booking_page_access"
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.gives_access(booking_page_id)));--> statement-breakpoint
CREATE POLICY "people who can change an event type change access" ON "public"."booking_page_access"
  FOR UPDATE TO authenticated USING ((SELECT private.gives_access(booking_page_id))) WITH CHECK ((SELECT private.gives_access(booking_page_id)));--> statement-breakpoint
CREATE POLICY "people who can change an event type take access away" ON "public"."booking_page_access"
  FOR DELETE TO authenticated USING ((SELECT private.gives_access(booking_page_id)));--> statement-breakpoint

-- Makes the people who have access the ones given, all at once or not at all. The rules above decide.
CREATE FUNCTION public.set_event_type_access(p_booking_page_id uuid, p_people jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
  v_business uuid;
BEGIN
  SELECT business_id INTO v_business FROM public.booking_pages WHERE id = p_booking_page_id;
  IF v_business IS NULL OR NOT private.gives_access(p_booking_page_id) THEN
    RAISE EXCEPTION 'You can''t change who has access' USING ERRCODE = '42501';
  END IF;
  UPDATE public.booking_page_access a SET can_edit = n.can_edit
    FROM jsonb_to_recordset(p_people) AS n(membership_id uuid, can_edit boolean)
    WHERE a.booking_page_id = p_booking_page_id AND a.membership_id = n.membership_id AND a.can_edit <> n.can_edit AND n.can_edit;
  INSERT INTO public.booking_page_access (booking_page_id, membership_id, business_id, can_edit)
    SELECT p_booking_page_id, n.membership_id, v_business, n.can_edit FROM jsonb_to_recordset(p_people) AS n(membership_id uuid, can_edit boolean)
    WHERE NOT EXISTS (SELECT 1 FROM public.booking_page_access a WHERE a.booking_page_id = p_booking_page_id AND a.membership_id = n.membership_id);
  -- Taking access away comes last, and in one go with the rest of it, because it may be the asker's own.
  WITH less AS (
    UPDATE public.booking_page_access a SET can_edit = false
      FROM jsonb_to_recordset(p_people) AS n(membership_id uuid, can_edit boolean)
      WHERE a.booking_page_id = p_booking_page_id AND a.membership_id = n.membership_id AND a.can_edit AND NOT n.can_edit
  )
  DELETE FROM public.booking_page_access a WHERE a.booking_page_id = p_booking_page_id
    AND NOT EXISTS (SELECT 1 FROM jsonb_to_recordset(p_people) AS n(membership_id uuid, can_edit boolean) WHERE n.membership_id = a.membership_id);
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.set_event_type_access(uuid, jsonb) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.set_event_type_access(uuid, jsonb) TO authenticated;
