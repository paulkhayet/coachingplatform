-- Guests who choose who they meet (D-150) see that person's photo, so anyone may open the one in use, for as long as
-- the event type is on. As before, a personal account's photo is public too, and everyone else's stay private.
CREATE OR REPLACE FUNCTION private.is_public_photo(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.avatar_path = p_path
      AND p.id = CASE WHEN split_part(p_path, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN split_part(p_path, '/', 1)::uuid END
      AND (
        EXISTS (SELECT 1 FROM public.businesses b WHERE b.kind = 'personal' AND b.created_by = p.id)
        OR EXISTS (
          SELECT 1 FROM public.memberships m
          JOIN public.booking_page_hosts h ON h.membership_id = m.id
          JOIN public.booking_pages e ON e.id = h.booking_page_id
          WHERE m.user_id = p.id AND m.status = 'active' AND e.guest_picks AND e.active
        )
      )
  );
$$;
