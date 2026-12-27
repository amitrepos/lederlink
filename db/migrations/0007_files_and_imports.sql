CREATE TABLE "files" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "files_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"order_id" integer NOT NULL,
	"update_id" integer,
	"kind" text NOT NULL,
	"storage_name" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"shared_with_brand" boolean DEFAULT false NOT NULL,
	"shared_with_supplier" boolean DEFAULT false NOT NULL,
	"uploaded_by" integer NOT NULL,
	"uploaded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "files_storage_name_unique" UNIQUE("storage_name"),
	CONSTRAINT "known_file_kind" CHECK ("files"."kind" in ('photo', 'sample_report', 'inline_report', 'final_report', 'purchase_order', 'shipping_document', 'other')),
	CONSTRAINT "photo_belongs_to_update" CHECK (("files"."kind" = 'photo') = ("files"."update_id" is not null)),
	CONSTRAINT "photo_follows_update" CHECK ("files"."kind" <> 'photo' or not ("files"."shared_with_brand" or "files"."shared_with_supplier"))
);
--> statement-breakpoint
CREATE TABLE "import_mappings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "import_mappings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"brand_id" integer NOT NULL,
	"our_field" text NOT NULL,
	"their_column" text NOT NULL,
	CONSTRAINT "one_column_per_field" UNIQUE("brand_id","our_field")
);
--> statement-breakpoint
CREATE TABLE "imports" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "imports_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"brand_id" integer NOT NULL,
	"source" text NOT NULL,
	"source_name" text NOT NULL,
	"stored_copy" text NOT NULL,
	"settings" jsonb,
	"state" text DEFAULT 'preview' NOT NULL,
	"rows_new" integer DEFAULT 0 NOT NULL,
	"rows_changed" integer DEFAULT 0 NOT NULL,
	"rows_failed" integer DEFAULT 0 NOT NULL,
	"created_by" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_by" integer,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "imports_storedCopy_unique" UNIQUE("stored_copy"),
	CONSTRAINT "known_source" CHECK ("imports"."source" in ('excel', 'csv', 'google_sheet')),
	CONSTRAINT "confirmed_by_someone" CHECK ("imports"."state" in ('preview', 'cancelled') and "imports"."confirmed_by" is null and "imports"."confirmed_at" is null
        or "imports"."state" = 'confirmed' and "imports"."confirmed_by" is not null and "imports"."confirmed_at" is not null and "imports"."settings" is not null)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "import_id" integer;--> statement-breakpoint
ALTER TABLE "updates" ADD CONSTRAINT "update_with_its_order" UNIQUE("id","order_id");--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "files" ADD CONSTRAINT "files_update_of_same_order" FOREIGN KEY ("update_id","order_id") REFERENCES "public"."updates"("id","order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "import_mappings" ADD CONSTRAINT "import_mappings_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imports" ADD CONSTRAINT "imports_confirmed_by_users_id_fk" FOREIGN KEY ("confirmed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "files_order_id_index" ON "files" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "imports_brand_id_index" ON "imports" USING btree ("brand_id");--> statement-breakpoint
ALTER TABLE "orders" ADD CONSTRAINT "orders_import_id_imports_id_fk" FOREIGN KEY ("import_id") REFERENCES "public"."imports"("id") ON DELETE no action ON UPDATE no action;