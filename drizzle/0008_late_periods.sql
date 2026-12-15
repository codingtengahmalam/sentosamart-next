CREATE TABLE "late_periods" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "late_periods_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"store_id" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"last_success_at" timestamp with time zone,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "alerts" ADD COLUMN "late_period_id" integer;--> statement-breakpoint
ALTER TABLE "stores" ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "late_periods" ADD CONSTRAINT "late_periods_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "late_periods_one_open_idx" ON "late_periods" USING btree ("store_id") WHERE "late_periods"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "late_periods_store_started_idx" ON "late_periods" USING btree ("store_id","started_at");--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_late_period_id_late_periods_id_fk" FOREIGN KEY ("late_period_id") REFERENCES "public"."late_periods"("id") ON DELETE no action ON UPDATE no action;