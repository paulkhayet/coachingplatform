ALTER TABLE "licenses" DROP CONSTRAINT "licenses_product";--> statement-breakpoint
ALTER TABLE "licenses" ADD COLUMN "seats" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_seats" CHECK ("licenses"."seats" between 1 and 500 and ("licenses"."product" = 'team' or "licenses"."seats" = 1));--> statement-breakpoint
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_product" CHECK ("licenses"."product" in ('pro', 'team'));--> statement-breakpoint

-- D-086: a team pays per person, so people join only through an invitation, which the server checks against
-- the seats. Owners could also add people, or bring back someone who left, straight through the data API.
-- They keep every other change to their team, including removing people.
DROP POLICY "owners add memberships" ON "public"."memberships";--> statement-breakpoint
REVOKE INSERT, UPDATE ON "public"."memberships" FROM authenticated;--> statement-breakpoint
GRANT UPDATE ("role", "status", "title", "coaches", "financial", "specialties", "max_clients") ON "public"."memberships" TO authenticated;--> statement-breakpoint
CREATE FUNCTION private.rejoin_by_invitation() RETURNS trigger
  LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF current_user = 'authenticated' AND NEW.status = 'active' AND OLD.status <> 'active' THEN
    RAISE EXCEPTION 'Invite this person to bring them back.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.rejoin_by_invitation() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER rejoin_by_invitation BEFORE UPDATE OF status ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.rejoin_by_invitation();
