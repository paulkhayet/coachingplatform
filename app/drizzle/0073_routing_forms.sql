-- Routing forms (D-165): a few questions that send each guest to the right place. Nothing changes until someone makes one.
CREATE TABLE "old_form_links" (
	"business_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"form_id" uuid NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "old_form_links_business_id_slug_pk" PRIMARY KEY("business_id","slug")
);
--> statement-breakpoint
CREATE TABLE "routing_forms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"intro" text,
	"ask_contact" boolean DEFAULT true NOT NULL,
	"questions" jsonb NOT NULL,
	"rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fallback" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "routing_forms_name_length" CHECK (char_length("routing_forms"."name") between 2 and 100),
	CONSTRAINT "routing_forms_slug_format" CHECK ("routing_forms"."slug" ~ '^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$'),
	CONSTRAINT "routing_forms_intro_length" CHECK (char_length("routing_forms"."intro") <= 1000),
	CONSTRAINT "routing_forms_json" CHECK (jsonb_typeof("routing_forms"."questions") = 'array' and jsonb_typeof("routing_forms"."rules") = 'array' and jsonb_typeof("routing_forms"."fallback") = 'object')
);
--> statement-breakpoint
CREATE TABLE "routing_responses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"guest_name" text,
	"guest_email" text,
	"answers" jsonb NOT NULL,
	"rule_id" text,
	"kind" text NOT NULL,
	"booking_page_id" uuid,
	"host_membership_id" uuid,
	"booking_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "routing_responses_kind" CHECK ("routing_responses"."kind" in ('page', 'message', 'url')),
	CONSTRAINT "routing_responses_answers_array" CHECK (jsonb_typeof("routing_responses"."answers") = 'array')
);
--> statement-breakpoint
ALTER TABLE "old_form_links" ADD CONSTRAINT "old_form_links_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "old_form_links" ADD CONSTRAINT "old_form_links_form_id_routing_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."routing_forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_forms" ADD CONSTRAINT "routing_forms_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_forms" ADD CONSTRAINT "routing_forms_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_responses" ADD CONSTRAINT "routing_responses_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_responses" ADD CONSTRAINT "routing_responses_form_id_routing_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."routing_forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_responses" ADD CONSTRAINT "routing_responses_booking_page_id_booking_pages_id_fk" FOREIGN KEY ("booking_page_id") REFERENCES "public"."booking_pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_responses" ADD CONSTRAINT "routing_responses_host_membership_id_memberships_id_fk" FOREIGN KEY ("host_membership_id") REFERENCES "public"."memberships"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_responses" ADD CONSTRAINT "routing_responses_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "old_form_links_form_idx" ON "old_form_links" USING btree ("form_id");--> statement-breakpoint
CREATE UNIQUE INDEX "routing_forms_business_slug_key" ON "routing_forms" USING btree ("business_id","slug");--> statement-breakpoint
CREATE INDEX "routing_forms_created_by_idx" ON "routing_forms" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "routing_responses_form_idx" ON "routing_responses" USING btree ("form_id","created_at");--> statement-breakpoint
CREATE INDEX "routing_responses_business_idx" ON "routing_responses" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "routing_responses_page_idx" ON "routing_responses" USING btree ("booking_page_id");--> statement-breakpoint
CREATE INDEX "routing_responses_host_idx" ON "routing_responses" USING btree ("host_membership_id");--> statement-breakpoint
CREATE INDEX "routing_responses_booking_idx" ON "routing_responses" USING btree ("booking_id");--> statement-breakpoint

-- Only the server reads and writes these. Answers have guests' names and emails in them, and the server checks who's asking.
ALTER TABLE "public"."routing_forms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."old_form_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."routing_responses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."routing_forms", "public"."old_form_links", "public"."routing_responses" FROM anon, authenticated;--> statement-breakpoint

-- An event type, a group and a form can't have the same link (0063).
CREATE OR REPLACE FUNCTION private.one_link_each()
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
  IF TG_TABLE_NAME <> 'booking_pages' AND EXISTS (SELECT 1 FROM public.booking_pages p WHERE p.business_id = NEW.business_id AND p.slug = NEW.slug) THEN
    RAISE EXCEPTION 'An event type has that link' USING ERRCODE = '23505', CONSTRAINT = TG_TABLE_NAME || '_business_slug_key';
  END IF;
  IF TG_TABLE_NAME <> 'team_groups' AND EXISTS (SELECT 1 FROM public.team_groups g WHERE g.business_id = NEW.business_id AND g.slug = NEW.slug) THEN
    RAISE EXCEPTION 'A group has that link' USING ERRCODE = '23505', CONSTRAINT = TG_TABLE_NAME || '_business_slug_key';
  END IF;
  IF TG_TABLE_NAME <> 'routing_forms' AND EXISTS (SELECT 1 FROM public.routing_forms f WHERE f.business_id = NEW.business_id AND f.slug = NEW.slug) THEN
    RAISE EXCEPTION 'A form has that link' USING ERRCODE = '23505', CONSTRAINT = TG_TABLE_NAME || '_business_slug_key';
  END IF;
  -- Whatever used to have it doesn't get its guests any more. Each kind looks after its own old links (see keep_old_*_link).
  IF TG_TABLE_NAME <> 'booking_pages' THEN
    DELETE FROM public.old_page_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  END IF;
  IF TG_TABLE_NAME <> 'team_groups' THEN
    DELETE FROM public.old_group_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  END IF;
  IF TG_TABLE_NAME <> 'routing_forms' THEN
    DELETE FROM public.old_form_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER routing_forms_one_link_each BEFORE INSERT OR UPDATE OF slug ON public.routing_forms
  FOR EACH ROW EXECUTE FUNCTION private.one_link_each();--> statement-breakpoint

CREATE FUNCTION private.keep_old_form_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug = OLD.slug THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.old_form_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO public.old_form_links (business_id, slug, form_id) VALUES (NEW.business_id, OLD.slug, NEW.id)
    ON CONFLICT (business_id, slug) DO UPDATE SET form_id = EXCLUDED.form_id, changed_at = now();
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_old_form_link() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER routing_forms_keep_old_link AFTER INSERT OR UPDATE OF slug ON public.routing_forms
  FOR EACH ROW EXECUTE FUNCTION private.keep_old_form_link();
