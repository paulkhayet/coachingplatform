CREATE TABLE "poll_votes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"poll_id" uuid NOT NULL,
	"guest_name" text NOT NULL,
	"guest_email" text NOT NULL,
	"guest_timezone" text,
	"times" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "poll_votes_email" CHECK ("poll_votes"."guest_email" = lower("poll_votes"."guest_email") and char_length("poll_votes"."guest_email") between 3 and 254),
	CONSTRAINT "poll_votes_name_length" CHECK (char_length("poll_votes"."guest_name") between 1 and 120),
	CONSTRAINT "poll_votes_times" CHECK (jsonb_typeof("poll_votes"."times") = 'array' and jsonb_array_length("poll_votes"."times") <= 30)
);
--> statement-breakpoint
CREATE TABLE "polls" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"booking_page_id" uuid NOT NULL,
	"times" jsonb NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"booked_at" timestamp with time zone,
	CONSTRAINT "polls_times" CHECK (jsonb_typeof("polls"."times") = 'array' and jsonb_array_length("polls"."times") between 1 and 30)
);
--> statement-breakpoint
ALTER TABLE "booking_pages" DROP CONSTRAINT "booking_pages_for_client_link";--> statement-breakpoint
ALTER TABLE "poll_votes" ADD CONSTRAINT "poll_votes_poll_id_polls_id_fk" FOREIGN KEY ("poll_id") REFERENCES "public"."polls"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_booking_page_id_booking_pages_id_fk" FOREIGN KEY ("booking_page_id") REFERENCES "public"."booking_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "polls" ADD CONSTRAINT "polls_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "poll_votes_guest_key" ON "poll_votes" USING btree ("poll_id","guest_email");--> statement-breakpoint
CREATE INDEX "polls_business_idx" ON "polls" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "polls_page_key" ON "polls" USING btree ("booking_page_id");--> statement-breakpoint
CREATE INDEX "polls_created_by_idx" ON "polls" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_for_link" CHECK (not "booking_pages"."for_client_link" or ("booking_pages"."unlisted" and "booking_pages"."archived_at" is null));--> statement-breakpoint

-- D-170: polls and what people answered, with their names and email addresses. Only the server reads or writes these.
ALTER TABLE "public"."polls" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."polls" FROM anon, authenticated;--> statement-breakpoint
ALTER TABLE "public"."poll_votes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."poll_votes" FROM anon, authenticated;
