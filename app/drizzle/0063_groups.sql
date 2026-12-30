-- Groups of people on a team, each with a page of its own (D-152). Nothing changes until someone makes one.
CREATE TABLE "old_group_links" (
	"business_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"group_id" uuid NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "old_group_links_business_id_slug_pk" PRIMARY KEY("business_id","slug")
);
--> statement-breakpoint
CREATE TABLE "team_group_members" (
	"group_id" uuid NOT NULL,
	"membership_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_group_members_group_id_membership_id_pk" PRIMARY KEY("group_id","membership_id")
);
--> statement-breakpoint
CREATE TABLE "team_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"about" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_groups_name_length" CHECK (char_length("team_groups"."name") between 2 and 60),
	CONSTRAINT "team_groups_slug_format" CHECK ("team_groups"."slug" ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
	CONSTRAINT "team_groups_about_length" CHECK (char_length("team_groups"."about") <= 600)
);
--> statement-breakpoint
-- The key that people in a group refer to.
CREATE UNIQUE INDEX "team_groups_id_business_key" ON "team_groups" USING btree ("id","business_id");--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "page_visits" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "old_group_links" ADD CONSTRAINT "old_group_links_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "old_group_links" ADD CONSTRAINT "old_group_links_group_id_team_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."team_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_group_members" ADD CONSTRAINT "team_group_members_group_fk" FOREIGN KEY ("group_id","business_id") REFERENCES "public"."team_groups"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_group_members" ADD CONSTRAINT "team_group_members_membership_fk" FOREIGN KEY ("membership_id","business_id") REFERENCES "public"."memberships"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_groups" ADD CONSTRAINT "team_groups_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "old_group_links_group_idx" ON "old_group_links" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "team_group_members_membership_idx" ON "team_group_members" USING btree ("membership_id");--> statement-breakpoint
CREATE INDEX "team_group_members_business_idx" ON "team_group_members" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX "team_groups_business_slug_key" ON "team_groups" USING btree ("business_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "team_groups_business_name_key" ON "team_groups" USING btree ("business_id",lower("name"));--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_group_id_team_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."team_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_visits" ADD CONSTRAINT "page_visits_group_id_team_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."team_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "booking_pages_group_idx" ON "booking_pages" USING btree ("group_id") WHERE "booking_pages"."group_id" is not null;--> statement-breakpoint
CREATE INDEX "page_visits_group_idx" ON "page_visits" USING btree ("group_id") WHERE "page_visits"."group_id" is not null;--> statement-breakpoint

ALTER TABLE "public"."team_groups" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."team_group_members" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."old_group_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."old_group_links" FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL ON "public"."team_groups", "public"."team_group_members" FROM anon;--> statement-breakpoint
-- Groups are made by the server, which checks the plan.
REVOKE INSERT, UPDATE, TRUNCATE ON "public"."team_groups" FROM authenticated;--> statement-breakpoint
GRANT UPDATE ("name", "slug", "about") ON "public"."team_groups" TO authenticated;--> statement-breakpoint
REVOKE UPDATE, TRUNCATE ON "public"."team_group_members" FROM authenticated;--> statement-breakpoint

CREATE POLICY "members read groups" ON "public"."team_groups"
  FOR SELECT TO authenticated USING ((SELECT private.is_member(business_id)));--> statement-breakpoint
CREATE POLICY "managers change groups" ON "public"."team_groups"
  FOR UPDATE TO authenticated
  USING ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])))
  WITH CHECK ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])));--> statement-breakpoint
CREATE POLICY "managers remove groups" ON "public"."team_groups"
  FOR DELETE TO authenticated USING ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])));--> statement-breakpoint
CREATE POLICY "members read who is in groups" ON "public"."team_group_members"
  FOR SELECT TO authenticated USING ((SELECT private.is_member(business_id)));--> statement-breakpoint
CREATE POLICY "managers add people to groups" ON "public"."team_group_members"
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])));--> statement-breakpoint
CREATE POLICY "managers take people out of groups" ON "public"."team_group_members"
  FOR DELETE TO authenticated USING ((SELECT private.has_role(business_id, ARRAY['owner', 'admin']::public.member_role[])));--> statement-breakpoint

-- An event type and a group can't have the same link. Whoever asks for one waits for anyone else asking for the same one.
CREATE FUNCTION private.one_link_each()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug = OLD.slug THEN
    RETURN NEW;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.business_id::text || '/' || NEW.slug, 0));
  IF TG_TABLE_NAME = 'team_groups' THEN
    IF EXISTS (SELECT 1 FROM public.booking_pages p WHERE p.business_id = NEW.business_id AND p.slug = NEW.slug) THEN
      RAISE EXCEPTION 'An event type has that link' USING ERRCODE = '23505', CONSTRAINT = 'team_groups_business_slug_key';
    END IF;
    DELETE FROM public.old_page_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  ELSE
    IF EXISTS (SELECT 1 FROM public.team_groups g WHERE g.business_id = NEW.business_id AND g.slug = NEW.slug) THEN
      RAISE EXCEPTION 'A group has that link' USING ERRCODE = '23505', CONSTRAINT = 'booking_pages_business_slug_key';
    END IF;
    DELETE FROM public.old_group_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.one_link_each() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER team_groups_one_link_each BEFORE INSERT OR UPDATE OF slug ON public.team_groups
  FOR EACH ROW EXECUTE FUNCTION private.one_link_each();--> statement-breakpoint
CREATE TRIGGER booking_pages_one_link_each BEFORE INSERT OR UPDATE OF slug ON public.booking_pages
  FOR EACH ROW EXECUTE FUNCTION private.one_link_each();--> statement-breakpoint

-- A group's old link keeps going to it, as an event type's does (D-099).
CREATE FUNCTION private.keep_old_group_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug = OLD.slug THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.old_group_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO public.old_group_links (business_id, slug, group_id) VALUES (NEW.business_id, OLD.slug, NEW.id)
    ON CONFLICT (business_id, slug) DO UPDATE SET group_id = EXCLUDED.group_id, changed_at = now();
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_old_group_link() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER team_groups_keep_old_link AFTER INSERT OR UPDATE OF slug ON public.team_groups
  FOR EACH ROW EXECUTE FUNCTION private.keep_old_group_link();--> statement-breakpoint

-- An event type goes in a group of its own business, and unless you run the business, only in one you're in.
CREATE FUNCTION private.check_event_type_group()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.group_id IS NULL OR (TG_OP = 'UPDATE' AND NEW.group_id IS NOT DISTINCT FROM OLD.group_id) THEN
    RETURN NEW;
  END IF;
  IF NEW.for_client_link OR NOT EXISTS (SELECT 1 FROM public.team_groups g WHERE g.id = NEW.group_id AND g.business_id = NEW.business_id) THEN
    RAISE EXCEPTION 'That group can''t have this event type' USING ERRCODE = '23514';
  END IF;
  IF (SELECT auth.uid()) IS NOT NULL
    AND NOT private.has_role(NEW.business_id, ARRAY['owner', 'admin']::public.member_role[])
    AND NOT EXISTS (
      SELECT 1 FROM public.team_group_members gm JOIN public.memberships m ON m.id = gm.membership_id
      WHERE gm.group_id = NEW.group_id AND m.user_id = (SELECT auth.uid()) AND m.status = 'active')
  THEN
    RAISE EXCEPTION 'Only people in a group can add to it' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.check_event_type_group() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER booking_pages_check_group BEFORE INSERT OR UPDATE OF group_id ON public.booking_pages
  FOR EACH ROW EXECUTE FUNCTION private.check_event_type_group();--> statement-breakpoint

-- Someone who leaves the team leaves its groups.
CREATE FUNCTION private.leave_groups()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.team_group_members WHERE membership_id = NEW.id;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.leave_groups() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER memberships_leave_groups AFTER UPDATE OF status ON public.memberships
  FOR EACH ROW WHEN (OLD.status = 'active' AND NEW.status <> 'active') EXECUTE FUNCTION private.leave_groups();
