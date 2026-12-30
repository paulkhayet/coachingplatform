ALTER TABLE "client_links" ALTER COLUMN "guest_name" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "client_links" ALTER COLUMN "guest_email" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "open_times" jsonb;--> statement-breakpoint
ALTER TABLE "client_links" ADD COLUMN "one_off" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_open_times" CHECK ("booking_pages"."open_times" is null or ("booking_pages"."for_client_link" and jsonb_typeof("booking_pages"."open_times") = 'array'));--> statement-breakpoint
ALTER TABLE "client_links" ADD CONSTRAINT "client_links_one_off" CHECK (case when "client_links"."one_off" then "client_links"."sessions" is not distinct from 1 else "client_links"."guest_name" is not null and "client_links"."guest_email" is not null end);