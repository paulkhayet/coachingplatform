ALTER TABLE "businesses" ADD COLUMN "google_analytics_id" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "meta_pixel_id" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_measuring" CHECK ("businesses"."google_analytics_id" ~ '^G-[A-Z0-9]{6,16}$' and "businesses"."meta_pixel_id" ~ '^[0-9]{10,20}$');--> statement-breakpoint

-- D-164: owners set these like the rest of their profile (0054).
GRANT UPDATE (google_analytics_id, meta_pixel_id) ON public.businesses TO authenticated;
