ALTER TABLE "bookings" ADD COLUMN "added_by" uuid;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_added_by_profiles_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bookings_added_by_idx" ON "bookings" USING btree ("added_by") WHERE "bookings"."added_by" is not null;