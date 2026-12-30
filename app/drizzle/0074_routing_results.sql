CREATE TABLE "routing_starts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"form_id" uuid NOT NULL,
	"visit_key" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "routing_responses" ADD COLUMN "start_id" uuid;--> statement-breakpoint
ALTER TABLE "routing_starts" ADD CONSTRAINT "routing_starts_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_starts" ADD CONSTRAINT "routing_starts_form_id_routing_forms_id_fk" FOREIGN KEY ("form_id") REFERENCES "public"."routing_forms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "routing_starts_visit_key" ON "routing_starts" USING btree ("visit_key");--> statement-breakpoint
CREATE INDEX "routing_starts_form_idx" ON "routing_starts" USING btree ("form_id","created_at");--> statement-breakpoint
CREATE INDEX "routing_starts_business_idx" ON "routing_starts" USING btree ("business_id");--> statement-breakpoint
CREATE INDEX "routing_starts_keys_idx" ON "routing_starts" USING btree ("created_at") WHERE "routing_starts"."visit_key" is not null;--> statement-breakpoint
ALTER TABLE "routing_responses" ADD CONSTRAINT "routing_responses_start_id_routing_starts_id_fk" FOREIGN KEY ("start_id") REFERENCES "public"."routing_starts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routing_responses_start_idx" ON "routing_responses" USING btree ("start_id");--> statement-breakpoint

-- D-166: counted by the server, like visits.
ALTER TABLE "public"."routing_starts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."routing_starts" FROM anon, authenticated;
