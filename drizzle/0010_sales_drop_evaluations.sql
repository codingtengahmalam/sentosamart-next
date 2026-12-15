CREATE TABLE "sales_drop_evaluations" (
	"store_id" integer NOT NULL,
	"business_day" date NOT NULL,
	"evaluated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sales_drop_evaluations_store_id_business_day_pk" PRIMARY KEY("store_id","business_day")
);
--> statement-breakpoint
ALTER TABLE "sales_drop_evaluations" ADD CONSTRAINT "sales_drop_evaluations_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE no action ON UPDATE no action;