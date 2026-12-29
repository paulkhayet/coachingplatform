CREATE TABLE "page_visits" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"booking_page_id" uuid,
	"on_index" boolean NOT NULL,
	"visitor" uuid NOT NULL,
	"visitor_key" text,
	"visit_key" text,
	"source" text,
	"chose_time" boolean DEFAULT false NOT NULL,
	"booking_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "page_visits_source_length" CHECK (char_length("page_visits"."source") between 1 and 60),
	CONSTRAINT "page_visits_index" CHECK (not "page_visits"."on_index" or "page_visits"."booking_page_id" is null)
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "moves" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "page_visits" ADD CONSTRAINT "page_visits_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_visits" ADD CONSTRAINT "page_visits_booking_page_id_booking_pages_id_fk" FOREIGN KEY ("booking_page_id") REFERENCES "public"."booking_pages"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "page_visits" ADD CONSTRAINT "page_visits_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "page_visits_visit_key" ON "page_visits" USING btree ("visit_key");--> statement-breakpoint
CREATE INDEX "page_visits_business_created_idx" ON "page_visits" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "page_visits_page_idx" ON "page_visits" USING btree ("booking_page_id");--> statement-breakpoint
CREATE INDEX "page_visits_booking_idx" ON "page_visits" USING btree ("booking_id") WHERE "page_visits"."booking_id" is not null;--> statement-breakpoint
CREATE INDEX "page_visits_created_idx" ON "page_visits" USING brin ("created_at");--> statement-breakpoint
CREATE INDEX "page_visits_keys_idx" ON "page_visits" USING btree ("created_at") WHERE "page_visits"."visit_key" is not null;--> statement-breakpoint

-- D-146: visits to booking pages, for Analytics. Only the server reads or writes this.
ALTER TABLE "public"."page_visits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."page_visits" FROM anon, authenticated;
