-- The first product types, each with the starting stage list [O3, O6].
INSERT INTO product_types (name) VALUES ('Bags'), ('Shoes'), ('Garments'), ('Small leather goods')
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO stage_templates (product_type_id, name, position, planned_day)
SELECT product_types.id, stage.name, stage.position, stage.planned_day
FROM product_types
CROSS JOIN (VALUES
  ('Order confirmed', 1, 0),
  ('Sample approved', 2, 18),
  ('Materials in', 3, 35),
  ('Cutting', 4, 45),
  ('Stitching', 5, 60),
  ('Finishing', 6, 72),
  ('Final inspection', 7, 80),
  ('Shipped', 8, 86)
) AS stage (name, position, planned_day);
--> statement-breakpoint
-- Orders from before this change get their stages too.
INSERT INTO order_stages (order_id, name, position, planned_date)
SELECT orders.id, stage.name, stage.position, orders.start_date + stage.planned_day
FROM orders
JOIN stage_templates AS stage ON stage.product_type_id = orders.product_type_id;
--> statement-breakpoint
INSERT INTO page_texts (name, text) VALUES (
  'deal_news',
  'The EU-India agreement was signed on 16 December 2026 and is not in force yet. Press reports expect it to apply provisionally from summer 2027.'
);
