CREATE TYPE "public"."report_cadence" AS ENUM('daily', 'weekly', 'monthly');--> statement-breakpoint
CREATE TYPE "public"."report_delivery_status" AS ENUM('sending', 'sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."report_scope_kind" AS ENUM('all', 'region', 'store');--> statement-breakpoint
CREATE TABLE "report_deliveries" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "report_deliveries_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"scheduled_report_id" integer,
	"report_name" text NOT NULL,
	"period_from" date NOT NULL,
	"period_to" date NOT NULL,
	"reference_time" timestamp with time zone NOT NULL,
	"status" "report_delivery_status" NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"failure_reason" text,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "scheduled_report_recipients" (
	"scheduled_report_id" integer NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "scheduled_report_recipients_scheduled_report_id_user_id_pk" PRIMARY KEY("scheduled_report_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "scheduled_reports" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scheduled_reports_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"cadence" "report_cadence" NOT NULL,
	"scope_kind" "report_scope_kind" NOT NULL,
	"region_id" integer,
	"store_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scheduled_reports_scope" CHECK ((("scheduled_reports"."scope_kind" = 'region') = ("scheduled_reports"."region_id" is not null)) and (("scheduled_reports"."scope_kind" = 'store') = ("scheduled_reports"."store_id" is not null)))
);
--> statement-breakpoint
ALTER TABLE "report_deliveries" ADD CONSTRAINT "report_deliveries_scheduled_report_id_scheduled_reports_id_fk" FOREIGN KEY ("scheduled_report_id") REFERENCES "public"."scheduled_reports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_report_recipients" ADD CONSTRAINT "scheduled_report_recipients_scheduled_report_id_scheduled_reports_id_fk" FOREIGN KEY ("scheduled_report_id") REFERENCES "public"."scheduled_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_report_recipients" ADD CONSTRAINT "scheduled_report_recipients_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scheduled_reports" ADD CONSTRAINT "scheduled_reports_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "report_deliveries_one_per_period_idx" ON "report_deliveries" USING btree ("scheduled_report_id","period_from","period_to") WHERE "report_deliveries"."status" <> 'failed';--> statement-breakpoint
CREATE INDEX "report_deliveries_reference_time_idx" ON "report_deliveries" USING btree ("reference_time");