import { integer, pgTable, text } from 'drizzle-orm/pg-core';

/** Bags, shoes and so on. Each type gets its own stage list later [O3]. */
export const productTypes = pgTable('product_types', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});
