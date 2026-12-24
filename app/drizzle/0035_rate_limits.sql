CREATE TABLE "rate_limits" (
	"key" text PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"resets_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint

-- D-079: limits on public forms. Only the server reads or writes this.
ALTER TABLE "public"."rate_limits" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."rate_limits" FROM anon, authenticated;
