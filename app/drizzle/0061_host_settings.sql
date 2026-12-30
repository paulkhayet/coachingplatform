-- What each host of an event type has of their own there, and guests choosing who they meet (D-150). Nothing changes for the
-- event types that are there already: everyone has the same priority, uses its hours and place, and on the ones several
-- people host together, is always there. The policies on both tables cover the new columns.
ALTER TABLE "booking_page_hosts" ADD COLUMN "pool" smallint;--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD COLUMN "priority" smallint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD COLUMN "hours" jsonb;--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD COLUMN "location_type" "location_type";--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD COLUMN "location_detail" text;--> statement-breakpoint
ALTER TABLE "booking_pages" ADD COLUMN "guest_picks" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD CONSTRAINT "booking_page_hosts_pool" CHECK ("booking_page_hosts"."pool" between 1 and 3);--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD CONSTRAINT "booking_page_hosts_priority" CHECK ("booking_page_hosts"."priority" between -1 and 1);--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD CONSTRAINT "booking_page_hosts_hours_array" CHECK ("booking_page_hosts"."hours" is null or jsonb_typeof("booking_page_hosts"."hours") = 'array');--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD CONSTRAINT "booking_page_hosts_place" CHECK ("booking_page_hosts"."location_type" is not null or "booking_page_hosts"."location_detail" is null);--> statement-breakpoint
ALTER TABLE "booking_page_hosts" ADD CONSTRAINT "booking_page_hosts_place_length" CHECK (char_length("booking_page_hosts"."location_detail") <= 500);--> statement-breakpoint
ALTER TABLE "booking_pages" ADD CONSTRAINT "booking_pages_guest_picks" CHECK (not "booking_pages"."guest_picks" or ("booking_pages"."host_membership_id" is null and not "booking_pages"."needs_everyone" and "booking_pages"."places" is null and not "booking_pages"."for_client_link"));