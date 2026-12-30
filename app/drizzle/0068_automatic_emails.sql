CREATE TABLE "booking_emails" (
	"booking_id" uuid NOT NULL,
	"key" text NOT NULL,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "booking_emails_booking_id_key_pk" PRIMARY KEY("booking_id","key")
);
--> statement-breakpoint
CREATE TABLE "email_stops" (
	"business_id" uuid NOT NULL,
	"email" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_stops_business_id_email_pk" PRIMARY KEY("business_id","email"),
	CONSTRAINT "email_stops_email" CHECK ("email_stops"."email" = lower("email_stops"."email"))
);
--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "emails" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "no_show_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "booking_emails" ADD CONSTRAINT "booking_emails_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_stops" ADD CONSTRAINT "email_stops_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_no_show_idx" ON "bookings" USING btree ("no_show_at") WHERE "bookings"."no_show_at" is not null;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_emails" CHECK (jsonb_typeof("booking_pages"."emails") = 'array' and jsonb_array_length("booking_pages"."emails") <= 10 and jsonb_array_length("booking_pages"."emails") = jsonb_array_length(jsonb_path_query_array("booking_pages"."emails", 'strict $[*] ? (@.id like_regex "^[a-z0-9-]{1,40}$" && @.on like_regex "^(booked|before|after|cancelled|no_show)$" && @.minutes >= 0 && @.minutes <= 43200 && @.since >= 0 && @.since <= 4102444800000 && @.subject.type() == "string" && @.body.type() == "string")', '{}', true)));--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_no_show" CHECK ("bookings"."no_show_at" is null or ("bookings"."places" is null and "bookings"."main_booking_id" is null));--> statement-breakpoint
-- D-158: which automatic emails have gone out, and who doesn't want them. Only the server reads or writes these.
ALTER TABLE "public"."booking_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."email_stops" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."booking_emails", "public"."email_stops" FROM anon, authenticated;
