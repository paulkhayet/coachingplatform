CREATE TABLE "offers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"price_cents" integer NOT NULL,
	"sessions" integer,
	"booking_page_id" uuid,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "offers_title_length" CHECK (char_length("offers"."title") between 1 and 80),
	CONSTRAINT "offers_description_length" CHECK (char_length("offers"."description") <= 1000),
	CONSTRAINT "offers_price" CHECK ("offers"."price_cents" between 50 and 5000000),
	CONSTRAINT "offers_sessions" CHECK (("offers"."sessions" is null) = ("offers"."booking_page_id" is null) and coalesce("offers"."sessions", 1) between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "purchases" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"business_id" uuid NOT NULL,
	"offer_id" uuid,
	"title" text NOT NULL,
	"sessions" integer,
	"buyer_name" text NOT NULL,
	"buyer_email" text NOT NULL,
	"price_cents" integer NOT NULL,
	"discount_code_id" uuid,
	"discount_cents" integer,
	"status" text DEFAULT 'pending' NOT NULL,
	"stripe_account_id" text,
	"stripe_checkout_session_id" text,
	"stripe_payment_intent_id" text,
	"client_link_id" uuid,
	"refunded_cents" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchases_status" CHECK ("purchases"."status" in ('pending', 'paid', 'refunded', 'expired')),
	CONSTRAINT "purchases_amounts" CHECK ("purchases"."price_cents" >= 0 and coalesce("purchases"."discount_cents", 1) > 0 and "purchases"."refunded_cents" between 0 and "purchases"."price_cents"),
	CONSTRAINT "purchases_buyer_name_length" CHECK (char_length("purchases"."buyer_name") between 1 and 120),
	CONSTRAINT "purchases_buyer_email_length" CHECK (char_length("purchases"."buyer_email") between 3 and 254)
);
--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_booking_page_id_booking_pages_id_fk" FOREIGN KEY ("booking_page_id") REFERENCES "public"."booking_pages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offers" ADD CONSTRAINT "offers_created_by_profiles_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_offer_id_offers_id_fk" FOREIGN KEY ("offer_id") REFERENCES "public"."offers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_discount_code_id_discount_codes_id_fk" FOREIGN KEY ("discount_code_id") REFERENCES "public"."discount_codes"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_client_link_id_client_links_id_fk" FOREIGN KEY ("client_link_id") REFERENCES "public"."client_links"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "offers_business_idx" ON "offers" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "offers_page_key" ON "offers" USING btree ("booking_page_id");--> statement-breakpoint
CREATE INDEX "offers_created_by_idx" ON "offers" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "purchases_business_idx" ON "purchases" USING btree ("business_id","created_at");--> statement-breakpoint
CREATE INDEX "purchases_offer_idx" ON "purchases" USING btree ("offer_id");--> statement-breakpoint
CREATE INDEX "purchases_discount_code_idx" ON "purchases" USING btree ("discount_code_id") WHERE "purchases"."discount_code_id" is not null;--> statement-breakpoint
CREATE INDEX "purchases_client_link_idx" ON "purchases" USING btree ("client_link_id") WHERE "purchases"."client_link_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "purchases_checkout_key" ON "purchases" USING btree ("stripe_checkout_session_id");--> statement-breakpoint
CREATE INDEX "purchases_payment_idx" ON "purchases" USING btree ("stripe_payment_intent_id") WHERE "purchases"."stripe_payment_intent_id" is not null;--> statement-breakpoint

-- D-172: only the server reads or writes what's for sale and who bought it.
ALTER TABLE "public"."offers" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "public"."purchases" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."offers" FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL ON "public"."purchases" FROM anon, authenticated;
