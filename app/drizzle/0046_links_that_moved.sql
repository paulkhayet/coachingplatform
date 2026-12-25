CREATE TABLE "old_business_links" (
	"slug" text PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "old_page_links" (
	"business_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"booking_page_id" uuid NOT NULL,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "old_page_links_business_id_slug_pk" PRIMARY KEY("business_id","slug")
);
--> statement-breakpoint
ALTER TABLE "old_business_links" ADD CONSTRAINT "old_business_links_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "old_page_links" ADD CONSTRAINT "old_page_links_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "old_page_links" ADD CONSTRAINT "old_page_links_booking_page_id_booking_pages_id_fk" FOREIGN KEY ("booking_page_id") REFERENCES "public"."booking_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "old_business_links_business_idx" ON "old_business_links" USING btree ("business_id","changed_at");--> statement-breakpoint
CREATE INDEX "old_page_links_page_idx" ON "old_page_links" USING btree ("booking_page_id");--> statement-breakpoint

ALTER TABLE "public"."old_business_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."old_page_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."old_business_links", "public"."old_page_links" FROM anon, authenticated;--> statement-breakpoint

-- D-099: a link that's been changed keeps going to whoever had it, so nobody else may take it. This runs after the
-- change, not before: someone waiting for a link that's being given up right now has to see that it has moved.
-- An account keeps its last 10 old links, so nobody can collect names by changing theirs over and over.
CREATE FUNCTION private.keep_old_business_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug = OLD.slug THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM public.old_business_links l WHERE l.slug = NEW.slug AND l.business_id <> NEW.id) THEN
    RAISE EXCEPTION 'That link still belongs to someone else' USING ERRCODE = '23505', CONSTRAINT = 'businesses_slug_key';
  END IF;
  -- Someone going back to a link they had.
  DELETE FROM public.old_business_links WHERE slug = NEW.slug;
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO public.old_business_links (slug, business_id, changed_at) VALUES (OLD.slug, NEW.id, clock_timestamp());
    DELETE FROM public.old_business_links WHERE slug IN (
      SELECT l.slug FROM public.old_business_links l WHERE l.business_id = NEW.id ORDER BY l.changed_at DESC OFFSET 10);
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_old_business_link() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER businesses_keep_old_link
  AFTER INSERT OR UPDATE OF slug ON public.businesses
  FOR EACH ROW EXECUTE FUNCTION private.keep_old_business_link();--> statement-breakpoint

-- The same for event types, whose links are only unique within their account. Its owner may use an old one again
-- for another event type, and then it's that one's.
CREATE FUNCTION private.keep_old_page_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.slug = OLD.slug THEN
    RETURN NULL;
  END IF;
  DELETE FROM public.old_page_links WHERE business_id = NEW.business_id AND slug = NEW.slug;
  IF TG_OP = 'UPDATE' THEN
    INSERT INTO public.old_page_links (business_id, slug, booking_page_id) VALUES (NEW.business_id, OLD.slug, NEW.id)
    ON CONFLICT (business_id, slug) DO UPDATE SET booking_page_id = EXCLUDED.booking_page_id, changed_at = now();
  END IF;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.keep_old_page_link() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER booking_pages_keep_old_link
  AFTER INSERT OR UPDATE OF slug ON public.booking_pages
  FOR EACH ROW EXECUTE FUNCTION private.keep_old_page_link();
