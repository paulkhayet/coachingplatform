CREATE TABLE "discount_codes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"code" text NOT NULL,
	"percent_off" integer,
	"amount_off_cents" integer,
	"ends_at" timestamp with time zone,
	"max_uses" integer,
	"ended_at" timestamp with time zone,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "discount_codes_code" CHECK ("discount_codes"."code" ~ '^[A-Z0-9][A-Z0-9-]{2,29}$'),
	CONSTRAINT "discount_codes_off" CHECK (num_nonnulls("discount_codes"."percent_off", "discount_codes"."amount_off_cents") = 1 and coalesce("discount_codes"."percent_off", 1) between 1 and 100 and coalesce("discount_codes"."amount_off_cents", 1) between 1 and 1000000),
	CONSTRAINT "discount_codes_max_uses" CHECK ("discount_codes"."max_uses" is null or "discount_codes"."max_uses" between 1 and 100000)
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "discount_code_id" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "discount_cents" integer;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD CONSTRAINT "discount_codes_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discount_codes" ADD CONSTRAINT "discount_codes_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "discount_codes_code_key" ON "discount_codes" USING btree ("business_id","code");--> statement-breakpoint
CREATE INDEX "discount_codes_created_by_idx" ON "discount_codes" USING btree ("created_by");--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_discount_code_id_discount_codes_id_fk" FOREIGN KEY ("discount_code_id") REFERENCES "public"."discount_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_discount_code_idx" ON "bookings" USING btree ("discount_code_id") WHERE "bookings"."discount_code_id" is not null;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_discount" CHECK ("bookings"."discount_cents" is null or "bookings"."discount_cents" > 0);--> statement-breakpoint

-- D-171: only the server reads or writes discount codes.
ALTER TABLE "public"."discount_codes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."discount_codes" FROM anon, authenticated;
