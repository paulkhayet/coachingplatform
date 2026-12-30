CREATE TABLE "api_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"created_by" uuid NOT NULL,
	"hash" text NOT NULL,
	"ending" text NOT NULL,
	"last_used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "api_keys_shape" CHECK (char_length("api_keys"."hash") = 64 and char_length("api_keys"."ending") = 4)
);
--> statement-breakpoint
ALTER TABLE "webhooks" ADD COLUMN "api_key_id" uuid;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "api_keys_hash_unique" ON "api_keys" USING btree ("hash");--> statement-breakpoint
CREATE INDEX "api_keys_business_idx" ON "api_keys" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "api_keys_created_by_idx" ON "api_keys" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "webhooks" ADD CONSTRAINT "webhooks_api_key_id_api_keys_id_fk" FOREIGN KEY ("api_key_id") REFERENCES "public"."api_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "webhooks_api_key_idx" ON "webhooks" USING btree ("api_key_id") WHERE "webhooks"."api_key_id" is not null;--> statement-breakpoint

-- D-176: only the server reads or writes these.
ALTER TABLE "public"."api_keys" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."api_keys" FROM anon, authenticated;--> statement-breakpoint

-- Someone who stops being an owner or administrator can't go on hearing about everyone's bookings with a key they made.
CREATE FUNCTION private.end_api_keys()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.api_keys WHERE business_id = OLD.business_id AND created_by = OLD.user_id;
  RETURN NULL;
END;
$$;--> statement-breakpoint
REVOKE ALL ON FUNCTION private.end_api_keys() FROM PUBLIC, anon, authenticated;--> statement-breakpoint
CREATE TRIGGER memberships_end_api_keys AFTER UPDATE OF role, status ON public.memberships
  FOR EACH ROW WHEN (NEW.status <> 'active' OR NEW.role NOT IN ('owner', 'admin')) EXECUTE FUNCTION private.end_api_keys();--> statement-breakpoint
CREATE TRIGGER memberships_gone_end_api_keys AFTER DELETE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.end_api_keys();
