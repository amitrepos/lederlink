CREATE TABLE "duty_rates" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "duty_rates_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"sim_product_id" integer NOT NULL,
	"country" text NOT NULL,
	"rate_today" numeric(5, 2) NOT NULL,
	"rate_with_deal" numeric(5, 2) NOT NULL,
	"reason" text NOT NULL,
	"sources" jsonb NOT NULL,
	"checked_on" date,
	CONSTRAINT "one_rate_per_product_and_country" UNIQUE("sim_product_id","country"),
	CONSTRAINT "known_country" CHECK ("duty_rates"."country" in ('India', 'China', 'Vietnam', 'Bangladesh', 'Pakistan')),
	CONSTRAINT "rate_today_percent" CHECK ("duty_rates"."rate_today" between 0 and 100),
	CONSTRAINT "rate_with_deal_percent" CHECK ("duty_rates"."rate_with_deal" between 0 and 100)
);
--> statement-breakpoint
CREATE TABLE "sim_products" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "sim_products_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" text NOT NULL,
	"customs_code" text NOT NULL,
	"default_price" numeric(10, 2) NOT NULL,
	"default_freight" numeric(10, 2) NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "sim_products_name_unique" UNIQUE("name"),
	CONSTRAINT "sim_products_position_unique" UNIQUE("position"),
	CONSTRAINT "customs_code_10_digits" CHECK ("sim_products"."customs_code" ~ '^[0-9]{10}$'),
	CONSTRAINT "prices_not_negative" CHECK ("sim_products"."default_price" >= 0 and "sim_products"."default_freight" >= 0)
);
--> statement-breakpoint
ALTER TABLE "duty_rates" ADD CONSTRAINT "duty_rates_sim_product_id_sim_products_id_fk" FOREIGN KEY ("sim_product_id") REFERENCES "public"."sim_products"("id") ON DELETE no action ON UPDATE no action;