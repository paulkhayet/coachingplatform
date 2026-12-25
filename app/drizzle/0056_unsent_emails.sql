CREATE TABLE "unsent_emails" (
	"key" text PRIMARY KEY NOT NULL,
	"business_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"booking_state" text NOT NULL,
	"recipient" text NOT NULL,
	"reply_to" text,
	"message" jsonb NOT NULL,
	"next_try_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "unsent_emails" ADD CONSTRAINT "unsent_emails_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unsent_emails" ADD CONSTRAINT "unsent_emails_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "unsent_emails_next_try_idx" ON "unsent_emails" USING btree ("next_try_at");--> statement-breakpoint
CREATE INDEX "unsent_emails_booking_idx" ON "unsent_emails" USING btree ("booking_id");--> statement-breakpoint
CREATE INDEX "unsent_emails_business_idx" ON "unsent_emails" USING btree ("business_id");--> statement-breakpoint

-- D-123: booking emails waiting to be tried again. Only the server reads or writes this.
ALTER TABLE "public"."unsent_emails" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."unsent_emails" FROM anon, authenticated;
