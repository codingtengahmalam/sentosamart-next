CREATE TYPE "public"."pull_kind" AS ENUM('sales', 'stock', 'members');--> statement-breakpoint
CREATE TYPE "public"."pull_outcome" AS ENUM('success', 'failed');--> statement-breakpoint
CREATE TYPE "public"."sale_line_type" AS ENUM('sale', 'return', 'void');--> statement-breakpoint
CREATE TABLE "pulls" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "pulls_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"store_id" integer NOT NULL,
	"kind" "pull_kind" NOT NULL,
	"reference_time" timestamp with time zone NOT NULL,
	"outcome" "pull_outcome" NOT NULL,
	"error" text,
	"record_count" integer DEFAULT 0 NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sale_lines" (
	"store_id" integer NOT NULL,
	"transaction_no" text NOT NULL,
	"line_no" integer NOT NULL,
	"sold_at" timestamp with time zone NOT NULL,
	"business_day" date NOT NULL,
	"type" "sale_line_type" NOT NULL,
	"product_id" integer NOT NULL,
	"quantity" integer NOT NULL,
	"net_amount" integer NOT NULL,
	"member_card_no" text,
	CONSTRAINT "sale_lines_store_id_transaction_no_line_no_pk" PRIMARY KEY("store_id","transaction_no","line_no")
);
--> statement-breakpoint
ALTER TABLE "pulls" ADD CONSTRAINT "pulls_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sale_lines" ADD CONSTRAINT "sale_lines_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pulls_store_kind_reference_time_idx" ON "pulls" USING btree ("store_id","kind","reference_time");--> statement-breakpoint
CREATE INDEX "sale_lines_store_day_idx" ON "sale_lines" USING btree ("store_id","business_day");--> statement-breakpoint
CREATE INDEX "sale_lines_day_idx" ON "sale_lines" USING btree ("business_day");--> statement-breakpoint
CREATE INDEX "sale_lines_member_card_idx" ON "sale_lines" USING btree ("member_card_no");