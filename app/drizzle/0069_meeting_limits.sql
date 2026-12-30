CREATE TABLE "availability_limits" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"max_per_day" integer,
	"max_per_week" integer,
	"max_per_month" integer,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_limits_day" CHECK ("availability_limits"."max_per_day" is null or "availability_limits"."max_per_day" between 1 and 100),
	CONSTRAINT "availability_limits_week" CHECK ("availability_limits"."max_per_week" is null or "availability_limits"."max_per_week" between 1 and 500),
	CONSTRAINT "availability_limits_month" CHECK ("availability_limits"."max_per_month" is null or "availability_limits"."max_per_month" between 1 and 2000)
);
--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "max_per_week" integer;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "max_per_month" integer;--> statement-breakpoint
ALTER TABLE "availability_limits" ADD CONSTRAINT "availability_limits_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_max_per_week" CHECK ("booking_pages"."max_per_week" is null or "booking_pages"."max_per_week" between 1 and 500);--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_max_per_month" CHECK ("booking_pages"."max_per_month" is null or "booking_pages"."max_per_month" between 1 and 2000);--> statement-breakpoint
-- D-160: private to each person, like their hours and time off (D-057).
ALTER TABLE "public"."availability_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."availability_limits" FROM anon, authenticated;--> statement-breakpoint
GRANT SELECT, INSERT, UPDATE, DELETE ON "public"."availability_limits" TO authenticated;--> statement-breakpoint
CREATE POLICY "people manage their own limits" ON "public"."availability_limits"
  FOR ALL TO authenticated
  USING ("user_id" = (SELECT auth.uid()))
  WITH CHECK ("user_id" = (SELECT auth.uid()));
