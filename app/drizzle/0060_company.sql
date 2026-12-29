CREATE TABLE "site_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_key" text,
	"source" text,
	"opened_sign_up" boolean DEFAULT false NOT NULL,
	"user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_visits_source_length" CHECK (char_length("site_visits"."source") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "contact_requests" ADD COLUMN "answered_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "site_visits" ADD CONSTRAINT "site_visits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "site_visits_visitor_key" ON "site_visits" USING btree ("visitor_key");--> statement-breakpoint
CREATE INDEX "site_visits_created_idx" ON "site_visits" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "site_visits_user_idx" ON "site_visits" USING btree ("user_id") WHERE "site_visits"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "site_visits_keys_idx" ON "site_visits" USING btree ("created_at") WHERE "site_visits"."visitor_key" is not null;--> statement-breakpoint

-- D-147: visits to our own pages. Only the server reads or writes this.
ALTER TABLE "public"."site_visits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."site_visits" FROM anon, authenticated;
