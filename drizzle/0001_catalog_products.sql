CREATE TYPE "public"."product_category" AS ENUM('Sembako', 'Minuman', 'Makanan ringan', 'Susu dan olahan', 'Kebutuhan rumah', 'Perawatan diri', 'Lainnya');--> statement-breakpoint
CREATE TABLE "products" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "products_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" "product_category" NOT NULL,
	CONSTRAINT "products_code_unique" UNIQUE("code")
);
