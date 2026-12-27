CREATE TABLE "client_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"booking_page_id" uuid NOT NULL,
	"guest_name" text NOT NULL,
	"guest_email" text NOT NULL,
	"sessions" integer NOT NULL,
	"minutes" integer,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "client_links_sessions" CHECK ("client_links"."sessions" between 1 and 100),
	CONSTRAINT "client_links_minutes" CHECK ("client_links"."minutes" is null or "client_links"."minutes" between 5 and 480),
	CONSTRAINT "client_links_guest_name_length" CHECK (char_length("client_links"."guest_name") between 1 and 120),
	CONSTRAINT "client_links_guest_email_length" CHECK (char_length("client_links"."guest_email") between 3 and 254)
);
--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "unlisted" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "client_link_id" uuid;--> statement-breakpoint
ALTER TABLE "client_links" ADD CONSTRAINT "client_links_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_links" ADD CONSTRAINT "client_links_booking_page_id_booking_pages_id_fk" FOREIGN KEY ("booking_page_id") REFERENCES "public"."booking_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "client_links" ADD CONSTRAINT "client_links_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "client_links_business_idx" ON "client_links" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "client_links_page_idx" ON "client_links" USING btree ("booking_page_id");--> statement-breakpoint
CREATE INDEX "client_links_created_by_idx" ON "client_links" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_client_link_id_client_links_id_fk" FOREIGN KEY ("client_link_id") REFERENCES "public"."client_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_client_link_idx" ON "bookings" USING btree ("client_link_id") WHERE "bookings"."client_link_id" is not null;--> statement-breakpoint

-- D-137: links with a client's name and email, good for a set number of sessions. Only the server reads or writes this.
ALTER TABLE "public"."client_links" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."client_links" FROM anon, authenticated;
