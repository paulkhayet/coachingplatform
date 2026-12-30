CREATE TABLE "calendar_account_tokens" (
	"calendar_account_id" uuid PRIMARY KEY NOT NULL,
	"refresh_token_ciphertext" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_accounts" (
	"id" uuid PRIMARY KEY GENERATED ALWAYS AS (md5(user_id::text || ':' || provider || ':' || account_id)::uuid) STORED NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" text NOT NULL,
	"account_id" text NOT NULL,
	"email" text NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"busy_calendar_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"destination_calendar_id" text,
	"status" text DEFAULT 'active' NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "calendar_accounts_provider" CHECK ("calendar_accounts"."provider" in ('google', 'microsoft')),
	CONSTRAINT "calendar_accounts_status" CHECK ("calendar_accounts"."status" in ('active', 'needs_reconnect'))
);
--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "calendar_account_id" uuid;--> statement-breakpoint
ALTER TABLE "membership_availability" ADD COLUMN "destination_account_id" uuid;--> statement-breakpoint
ALTER TABLE "calendar_account_tokens" ADD CONSTRAINT "calendar_account_tokens_calendar_account_id_calendar_accounts_id_fk" FOREIGN KEY ("calendar_account_id") REFERENCES "public"."calendar_accounts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_accounts" ADD CONSTRAINT "calendar_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "calendar_accounts_user_idx" ON "calendar_accounts" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_accounts_one_destination" ON "calendar_accounts" USING btree ("user_id") WHERE "calendar_accounts"."destination_calendar_id" is not null;--> statement-breakpoint

-- D-177: only the server reads or writes these.
ALTER TABLE "public"."calendar_accounts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."calendar_accounts" FROM anon, authenticated;--> statement-breakpoint
ALTER TABLE "public"."calendar_account_tokens" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
REVOKE ALL ON "public"."calendar_account_tokens" FROM anon, authenticated;--> statement-breakpoint

-- Everyone's Google Calendar carries over as it is. The old tables stay as they were.
INSERT INTO "public"."calendar_accounts" ("user_id", "provider", "account_id", "email", "scopes", "busy_calendar_ids", "destination_calendar_id", "status", "last_error", "created_at", "updated_at")
  SELECT "user_id", 'google', "google_sub", "google_email", "scopes", "busy_calendar_ids", "destination_calendar_id", "status", "last_error", "created_at", "updated_at" FROM "public"."google_calendar_connections";--> statement-breakpoint
INSERT INTO "public"."calendar_account_tokens" ("calendar_account_id", "refresh_token_ciphertext", "updated_at")
  SELECT a."id", t."refresh_token_ciphertext", t."updated_at" FROM "public"."google_calendar_tokens" t JOIN "public"."calendar_accounts" a ON a."user_id" = t."user_id" AND a."provider" = 'google';--> statement-breakpoint
UPDATE "public"."membership_availability" o SET "destination_account_id" = a."id" FROM "public"."memberships" m JOIN "public"."calendar_accounts" a ON a."user_id" = m."user_id"
  WHERE m."id" = o."membership_id" AND o."destination_calendar_id" IS NOT NULL;--> statement-breakpoint
UPDATE "public"."bookings" b SET "calendar_account_id" = a."id" FROM "public"."calendar_accounts" a WHERE a."user_id" = b."host_user_id" AND b."google_calendar_id" IS NOT NULL;
