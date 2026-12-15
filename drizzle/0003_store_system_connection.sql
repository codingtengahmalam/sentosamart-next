-- Existing Stores get an empty address and token until the seeder or an Admin sets them.
ALTER TABLE "stores" ADD COLUMN "store_system_url" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "stores" ALTER COLUMN "store_system_url" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "access_token" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "stores" ALTER COLUMN "access_token" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "connected_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "deactivated_at" timestamp with time zone;
