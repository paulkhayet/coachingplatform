CREATE TABLE "availability_date_hours" (
	"user_id" uuid NOT NULL,
	"date" date NOT NULL,
	"hours" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "availability_date_hours_user_id_date_pk" PRIMARY KEY("user_id","date"),
	CONSTRAINT "availability_date_hours_ranges" CHECK (case when jsonb_typeof("availability_date_hours"."hours") = 'array' then jsonb_array_length("availability_date_hours"."hours") between 1 and 10 else false end)
);
--> statement-breakpoint
ALTER TABLE "availability_date_hours" ADD CONSTRAINT "availability_date_hours_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public"."availability_date_hours" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE POLICY "people manage their own date hours" ON "public"."availability_date_hours"
  FOR ALL TO authenticated
  USING ("user_id" = (SELECT auth.uid()))
  WITH CHECK ("user_id" = (SELECT auth.uid()));
