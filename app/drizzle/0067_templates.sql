CREATE TABLE "event_type_template_targets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"business_id" uuid NOT NULL,
	"membership_id" uuid,
	"group_id" uuid,
	CONSTRAINT "event_type_template_targets_one" CHECK (num_nonnulls("event_type_template_targets"."membership_id", "event_type_template_targets"."group_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "event_type_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"settings" jsonb NOT NULL,
	"locked" text[] NOT NULL,
	"locked_columns" text[] NOT NULL,
	"everyone" boolean DEFAULT false NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_type_templates_id_business_key" UNIQUE("id","business_id"),
	CONSTRAINT "event_type_templates_settings_object" CHECK (jsonb_typeof("event_type_templates"."settings") = 'object')
);
--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "event_type_template_targets" ADD CONSTRAINT "event_type_template_targets_template_fk" FOREIGN KEY ("template_id","business_id") REFERENCES "public"."event_type_templates"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_type_template_targets" ADD CONSTRAINT "event_type_template_targets_membership_fk" FOREIGN KEY ("membership_id","business_id") REFERENCES "public"."memberships"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_type_template_targets" ADD CONSTRAINT "event_type_template_targets_group_fk" FOREIGN KEY ("group_id","business_id") REFERENCES "public"."team_groups"("id","business_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_type_templates" ADD CONSTRAINT "event_type_templates_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_type_templates" ADD CONSTRAINT "event_type_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "event_type_template_targets_person_key" ON "event_type_template_targets" USING btree ("template_id","membership_id") WHERE "event_type_template_targets"."membership_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "event_type_template_targets_group_key" ON "event_type_template_targets" USING btree ("template_id","group_id") WHERE "event_type_template_targets"."group_id" is not null;--> statement-breakpoint
CREATE INDEX "event_type_template_targets_membership_idx" ON "event_type_template_targets" USING btree ("membership_id");--> statement-breakpoint
CREATE INDEX "event_type_template_targets_group_idx" ON "event_type_template_targets" USING btree ("group_id");--> statement-breakpoint
CREATE INDEX "event_type_template_targets_business_idx" ON "event_type_template_targets" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "event_type_templates_business_idx" ON "event_type_templates" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "event_type_templates_created_by_idx" ON "event_type_templates" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_template_id_event_type_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."event_type_templates"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "booking_pages_template_host_key" ON "booking_pages" USING btree ("template_id","host_membership_id") WHERE "booking_pages"."template_id" is not null;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_template_copy" CHECK ("booking_pages"."template_id" is null or ("booking_pages"."host_membership_id" is not null and not "booking_pages"."for_client_link"));--> statement-breakpoint
-- Event types that are set up once and given to people (D-157).

ALTER TABLE "public"."event_type_templates" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."event_type_template_targets" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."event_type_templates", "public"."event_type_template_targets" FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT ON "public"."event_type_templates", "public"."event_type_template_targets" TO authenticated;--> statement-breakpoint
CREATE POLICY "members read templates" ON "public"."event_type_templates"
  FOR SELECT TO authenticated USING ((SELECT private.is_member(business_id)));--> statement-breakpoint
CREATE POLICY "members read who has templates" ON "public"."event_type_template_targets"
  FOR SELECT TO authenticated USING ((SELECT private.is_member(business_id)));--> statement-breakpoint

-- What a template locks stays as it is on every copy, whoever asks: only the server changes it, on all of them at once.
-- Nobody passes a copy on to someone else either, or calls an event type of their own a copy.
CREATE FUNCTION private.keep_to_template()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_locked text[];
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' OR NEW.template_id IS DISTINCT FROM OLD.template_id THEN
    RAISE EXCEPTION 'Copies come from their template' USING ERRCODE = '42501';
  END IF;
  SELECT t.locked_columns || ARRAY['host_membership_id', 'needs_everyone'] INTO v_locked FROM public.event_type_templates t WHERE t.id = NEW.template_id;
  IF EXISTS (SELECT 1 FROM unnest(v_locked) AS c WHERE to_jsonb(NEW) -> c IS DISTINCT FROM to_jsonb(OLD) -> c) THEN
    RAISE EXCEPTION 'The template keeps that the same for everyone' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_to_template() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER booking_pages_no_copies_by_hand BEFORE INSERT ON public.booking_pages
  FOR EACH ROW WHEN (NEW.template_id IS NOT NULL) EXECUTE FUNCTION private.keep_to_template();--> statement-breakpoint
CREATE TRIGGER booking_pages_keep_to_template BEFORE UPDATE ON public.booking_pages
  FOR EACH ROW WHEN (NEW.template_id IS NOT NULL OR OLD.template_id IS NOT NULL) EXECUTE FUNCTION private.keep_to_template();
