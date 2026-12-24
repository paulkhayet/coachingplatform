CREATE TABLE "licenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"product" text DEFAULT 'pro' NOT NULL,
	"source" text NOT NULL,
	"livemode" boolean NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"amount_cents" integer DEFAULT 0 NOT NULL,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"refunded_at" timestamp with time zone,
	CONSTRAINT "licenses_product" CHECK ("licenses"."product" in ('pro')),
	CONSTRAINT "licenses_source" CHECK ("licenses"."source" in ('stripe', 'complimentary')),
	CONSTRAINT "licenses_status" CHECK ("licenses"."status" in ('active', 'refunded') and ("licenses"."status" = 'refunded') = ("licenses"."refunded_at" is not null)),
	CONSTRAINT "licenses_amount" CHECK ("licenses"."amount_cents" >= 0),
	CONSTRAINT "licenses_stripe_ids" CHECK (("licenses"."source" = 'stripe') = ("licenses"."stripe_checkout_session_id" is not null) and ("licenses"."stripe_payment_intent_id" is null or "licenses"."source" = 'stripe'))
);
--> statement-breakpoint
ALTER TABLE "licenses" ADD CONSTRAINT "licenses_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "licenses_business_idx" ON "licenses" USING btree ("business_id");--> statement-breakpoint
CREATE UNIQUE INDEX "licenses_checkout_session_key" ON "licenses" USING btree ("stripe_checkout_session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "licenses_payment_intent_key" ON "licenses" USING btree ("stripe_payment_intent_id");--> statement-breakpoint

-- D-083: who has Pro. Only the server reads or writes this.
ALTER TABLE "public"."licenses" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."licenses" FROM anon, authenticated;
