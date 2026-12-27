CREATE SEQUENCE "public"."order_numbers" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 3001 CACHE 1;--> statement-breakpoint
CREATE TABLE "order_stages" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "order_stages_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"order_id" integer NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"planned_date" date NOT NULL,
	"completed_on" date,
	CONSTRAINT "one_stage_per_position" UNIQUE("order_id","position"),
	CONSTRAINT "stage_with_its_order" UNIQUE("id","order_id")
);
--> statement-breakpoint
CREATE TABLE "page_texts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "page_texts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "page_texts_name_unique" UNIQUE("name")
);
--> statement-breakpoint
CREATE TABLE "stage_templates" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stage_templates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"product_type_id" integer NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"planned_day" integer NOT NULL,
	CONSTRAINT "one_template_per_position" UNIQUE("product_type_id","position"),
	CONSTRAINT "planned_day_range" CHECK ("stage_templates"."planned_day" between 0 and 1000)
);
--> statement-breakpoint
CREATE TABLE "updates" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "updates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"order_id" integer NOT NULL,
	"order_stage_id" integer NOT NULL,
	"note" text NOT NULL,
	"completes_stage" boolean NOT NULL,
	"happened_on" date NOT NULL,
	"state" text DEFAULT 'pending' NOT NULL,
	"submitted_by" integer NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"return_reason" text,
	"replaces_update_id" integer,
	CONSTRAINT "updates_replacesUpdateId_unique" UNIQUE("replaces_update_id"),
	CONSTRAINT "review_fits_state" CHECK (case "updates"."state"
        when 'pending' then "updates"."reviewed_by" is null and "updates"."return_reason" is null
        when 'verified' then "updates"."reviewed_by" is not null and "updates"."return_reason" is null
        when 'returned' then "updates"."reviewed_by" is not null and "updates"."return_reason" <> ''
          and "updates"."return_reason" is not null
        else false end)
);
--> statement-breakpoint
ALTER TABLE "orders" ALTER COLUMN "order_number" SET DEFAULT 'LL-' || nextval('order_numbers');--> statement-breakpoint
ALTER TABLE "order_stages" ADD CONSTRAINT "order_stages_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stage_templates" ADD CONSTRAINT "stage_templates_product_type_id_product_types_id_fk" FOREIGN KEY ("product_type_id") REFERENCES "public"."product_types"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "updates" ADD CONSTRAINT "updates_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "updates" ADD CONSTRAINT "updates_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "updates" ADD CONSTRAINT "update_stage_of_same_order" FOREIGN KEY ("order_stage_id","order_id") REFERENCES "public"."order_stages"("id","order_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "updates" ADD CONSTRAINT "update_replaces_update" FOREIGN KEY ("replaces_update_id") REFERENCES "public"."updates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "one_open_completion_per_stage" ON "updates" USING btree ("order_stage_id") WHERE "updates"."completes_stage" and "updates"."state" = 'pending';--> statement-breakpoint
CREATE INDEX "updates_order_id_index" ON "updates" USING btree ("order_id");