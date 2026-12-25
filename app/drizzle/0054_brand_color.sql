ALTER TABLE "businesses" ADD COLUMN "brand_color" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_brand_color" CHECK ("businesses"."brand_color" ~ '^#[0-9a-f]{6}$');--> statement-breakpoint

-- D-108: owners edit it like the rest of their profile (0033 lists what they can change).
GRANT UPDATE (brand_color) ON public.businesses TO authenticated;
