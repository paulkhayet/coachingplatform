ALTER TABLE "businesses" ADD COLUMN "kind" text DEFAULT 'business' NOT NULL;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "coaching_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "businesses_one_personal_key" ON "businesses" USING btree ("created_by") WHERE "businesses"."kind" = 'personal';--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_kind" CHECK ("businesses"."kind" in ('personal', 'business'));--> statement-breakpoint

-- D-077: personal accounts, and the coaching suite as an opt-in.
-- Every business that exists today was set up for coaching, so it keeps everything it has.
UPDATE public.businesses SET coaching_enabled = true;--> statement-breakpoint

-- Owners edit their own business through RLS. The kind of account, the coaching switch and who created it
-- are the server's to set, so owners can update only the columns their settings change.
REVOKE UPDATE ON public.businesses FROM anon, authenticated;--> statement-breakpoint
GRANT UPDATE (name, slug, timezone, opening_hours, allow_advance_reservations, payment_reminder_hours, unpaid_cancellation_hours,
  logo_path, about, website_url, contact_email) ON public.businesses TO authenticated;--> statement-breakpoint

-- Booking links are now schedulefa.st/<slug>, next to the site's own pages. Mirrors RESERVED_SLUGS in
-- src/lib/booking/links.ts. Checked on new and changed slugs only, so existing links are untouched.
CREATE TABLE private.reserved_slugs (slug text PRIMARY KEY);--> statement-breakpoint
REVOKE ALL ON private.reserved_slugs FROM PUBLIC, anon, authenticated;--> statement-breakpoint
INSERT INTO private.reserved_slugs (slug) VALUES
  ('about'), ('abuse'), ('account'), ('accounts'), ('admin'), ('administrator'), ('affiliate'), ('affiliates'), ('api'),
  ('app'), ('apps'), ('assets'), ('auth'), ('availability'), ('billing'), ('blog'), ('book'), ('booking'), ('bookings'),
  ('brand'), ('business'), ('calendar'), ('calendly'), ('careers'), ('changelog'), ('check-email'), ('checkout'),
  ('compare'), ('contact'), ('contact-us'), ('cookies'), ('dashboard'), ('demo'), ('developers'), ('docs'), ('download'),
  ('embed'), ('event'), ('events'), ('explore'), ('family'), ('faq'), ('favicon'), ('features'), ('feedback'), ('fonts'),
  ('forgot-password'), ('free'), ('google'), ('help'), ('home'), ('images'), ('index'), ('integrations'), ('invite'),
  ('invites'), ('join'), ('legal'), ('licence'), ('license'), ('lifetime'), ('login'), ('logout'), ('mail'), ('meet'),
  ('meeting'), ('meetings'), ('new'), ('news'), ('null'), ('official'), ('onboarding'), ('partners'), ('pay'),
  ('payment'), ('payments'), ('press'), ('pricing'), ('privacy'), ('pro'), ('product'), ('profile'), ('public'),
  ('refer'), ('referral'), ('refund'), ('refunds'), ('register'), ('reset-password'), ('robots'), ('root'), ('sales'),
  ('schedule'), ('schedulefa-st'), ('schedulefast'), ('search'), ('security'), ('settings'), ('share'), ('sign-in'),
  ('sign-out'), ('sign-up'), ('signin'), ('signout'), ('signup'), ('sitemap'), ('staff'), ('static'), ('status'),
  ('stripe'), ('subscription'), ('support'), ('system'), ('team'), ('teams'), ('templates'), ('terms'), ('test'),
  ('undefined'), ('upgrade'), ('user'), ('users'), ('verify'), ('webhook'), ('webhooks'), ('welcome'), ('widget'),
  ('www'), ('zoom');--> statement-breakpoint

CREATE FUNCTION private.refuse_reserved_slug()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug = OLD.slug THEN
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM private.reserved_slugs r WHERE r.slug = NEW.slug) THEN
    RAISE EXCEPTION 'That link is reserved' USING ERRCODE = '23514', CONSTRAINT = 'businesses_slug_reserved';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.refuse_reserved_slug() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER businesses_refuse_reserved_slug
  BEFORE INSERT OR UPDATE OF slug ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION private.refuse_reserved_slug();--> statement-breakpoint

-- As before, plus: another business from someone who already runs a coaching business gets coaching too.
CREATE OR REPLACE FUNCTION public.create_business(p_name text, p_slug text, p_timezone text DEFAULT 'America/New_York')
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'You need to be signed in to create a business' USING ERRCODE = '42501';
  END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_timezone) THEN
    RAISE EXCEPTION 'Unknown time zone' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.businesses (name, slug, timezone, created_by, coaching_enabled)
  VALUES (btrim(p_name), lower(btrim(p_slug)), p_timezone, v_user, EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.businesses b ON b.id = m.business_id
    WHERE m.user_id = v_user AND m.role = 'owner' AND m.status = 'active' AND b.coaching_enabled
  ))
  RETURNING id INTO v_id;
  INSERT INTO public.memberships (business_id, user_id, role, status, coaches, financial, title)
  VALUES (v_id, v_user, 'owner', 'active', true, true, 'Owner');
  RETURN v_id;
END;
$$;--> statement-breakpoint

-- A personal account, ready to share: the person's link, themselves as its host, and one 30-minute meeting.
-- All or nothing. businesses_one_personal_key stops a second one.
CREATE FUNCTION public.create_personal_account(p_name text, p_slug text, p_timezone text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_name text := btrim(p_name);
  v_id uuid;
  v_membership uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'You need to be signed in to create an account' USING ERRCODE = '42501';
  END IF;
  IF p_timezone IS NULL OR NOT EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names WHERE name = p_timezone) THEN
    RAISE EXCEPTION 'Unknown time zone' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.businesses (name, slug, timezone, kind, created_by)
  VALUES (v_name, lower(btrim(p_slug)), p_timezone, 'personal', v_user)
  RETURNING id INTO v_id;
  INSERT INTO public.memberships (business_id, user_id, role, status, coaches, financial, title)
  VALUES (v_id, v_user, 'owner', 'active', true, true, 'Owner')
  RETURNING id INTO v_membership;
  INSERT INTO public.booking_pages (business_id, host_membership_id, slug, title, duration_minutes, location_type, location_detail)
  VALUES (v_id, v_membership, '30min', '30-minute meeting', 30, 'video_link', 'I’ll email you the meeting link before we meet.');
  UPDATE public.profiles SET full_name = v_name WHERE id = v_user AND full_name IS DISTINCT FROM v_name;
  RETURN v_id;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION public.create_personal_account(text, text, text) FROM PUBLIC, anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.create_personal_account(text, text, text) TO authenticated;--> statement-breakpoint

-- A personal account is named after its person, so it follows their profile name.
CREATE FUNCTION private.sync_personal_name()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.businesses SET name = btrim(NEW.full_name)
  WHERE created_by = NEW.id AND kind = 'personal' AND char_length(btrim(NEW.full_name)) BETWEEN 2 AND 80;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.sync_personal_name() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER profiles_sync_personal_name
  AFTER UPDATE OF full_name ON public.profiles
  FOR EACH ROW WHEN (NEW.full_name IS DISTINCT FROM OLD.full_name)
  EXECUTE FUNCTION private.sync_personal_name();--> statement-breakpoint

-- Someone with a personal account shows their photo on their public page, so anyone may open that one
-- file. Everyone else's photos, and photos that were replaced, stay private.
CREATE FUNCTION private.is_public_photo(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.businesses b
    JOIN public.profiles p ON p.id = b.created_by
    WHERE b.kind = 'personal' AND p.avatar_path = p_path
      AND b.created_by = CASE WHEN split_part(p_path, '/', 1) ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' THEN split_part(p_path, '/', 1)::uuid END
  );
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.is_public_photo(text) FROM PUBLIC;--> statement-breakpoint
GRANT USAGE ON SCHEMA private TO anon;--> statement-breakpoint
GRANT EXECUTE ON FUNCTION private.is_public_photo(text) TO anon, authenticated;--> statement-breakpoint
CREATE POLICY "anyone sees a personal account's photo" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'profile-photos' AND private.is_public_photo(name));
