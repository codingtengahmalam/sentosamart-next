CREATE TYPE "public"."alert_delivery_outcome" AS ENUM('sent', 'failed');--> statement-breakpoint
CREATE TYPE "public"."alert_kind" AS ENUM('stockout', 'sales_drop', 'late_store');--> statement-breakpoint
CREATE TABLE "alert_recipients" (
	"alert_id" integer NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"outcome" "alert_delivery_outcome" NOT NULL,
	"error" text,
	CONSTRAINT "alert_recipients_alert_id_email_pk" PRIMARY KEY("alert_id","email")
);
--> statement-breakpoint
CREATE TABLE "alerts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "alerts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"kind" "alert_kind" NOT NULL,
	"occurrence" text NOT NULL,
	"store_id" integer NOT NULL,
	"product_id" integer,
	"stockout_id" integer,
	"raised_at" timestamp with time zone NOT NULL,
	"details" jsonb,
	CONSTRAINT "alerts_occurrence_unique" UNIQUE("occurrence")
);
--> statement-breakpoint
CREATE TABLE "carried_products" (
	"store_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"first_carried_at" timestamp with time zone NOT NULL,
	CONSTRAINT "carried_products_store_id_product_id_pk" PRIMARY KEY("store_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "stock_batches" (
	"store_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"batch_no" text NOT NULL,
	"quantity" integer NOT NULL,
	"expiry_date" date NOT NULL,
	CONSTRAINT "stock_batches_store_id_product_id_batch_no_pk" PRIMARY KEY("store_id","product_id","batch_no")
);
--> statement-breakpoint
CREATE TABLE "stock_observations" (
	"pull_id" integer NOT NULL,
	"store_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"quantity" integer NOT NULL,
	CONSTRAINT "stock_observations_pull_id_product_id_pk" PRIMARY KEY("pull_id","product_id")
);
--> statement-breakpoint
CREATE TABLE "stockouts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stockouts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"store_id" integer NOT NULL,
	"product_id" integer NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_alert_id_alerts_id_fk" FOREIGN KEY ("alert_id") REFERENCES "public"."alerts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alert_recipients" ADD CONSTRAINT "alert_recipients_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alerts" ADD CONSTRAINT "alerts_stockout_id_stockouts_id_fk" FOREIGN KEY ("stockout_id") REFERENCES "public"."stockouts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carried_products" ADD CONSTRAINT "carried_products_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "carried_products" ADD CONSTRAINT "carried_products_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_batches" ADD CONSTRAINT "stock_batches_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_observations" ADD CONSTRAINT "stock_observations_pull_id_pulls_id_fk" FOREIGN KEY ("pull_id") REFERENCES "public"."pulls"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_observations" ADD CONSTRAINT "stock_observations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_observations" ADD CONSTRAINT "stock_observations_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockouts" ADD CONSTRAINT "stockouts_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stockouts" ADD CONSTRAINT "stockouts_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alerts_store_raised_at_idx" ON "alerts" USING btree ("store_id","raised_at");--> statement-breakpoint
CREATE INDEX "stock_batches_expiry_idx" ON "stock_batches" USING btree ("expiry_date");--> statement-breakpoint
CREATE INDEX "stock_observations_store_product_idx" ON "stock_observations" USING btree ("store_id","product_id","observed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "stockouts_one_open_idx" ON "stockouts" USING btree ("store_id","product_id") WHERE "stockouts"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "stockouts_started_at_idx" ON "stockouts" USING btree ("started_at");