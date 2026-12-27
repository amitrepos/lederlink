import { sql } from 'drizzle-orm';
import { check, date, integer, jsonb, numeric, pgTable, text, unique } from 'drizzle-orm/pg-core';
import type { Country } from '@/domain/landed-cost';

/** Bags, shoes and so on. Each type gets its own stage list later [O3]. */
export const productTypes = pgTable('product_types', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

/** Products in the landed cost simulator [S2]. Prices are examples a visitor can change. */
export const simProducts = pgTable(
  'sim_products',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull().unique(),
    customsCode: text().notNull(),
    defaultPrice: numeric({ precision: 10, scale: 2, mode: 'number' }).notNull(),
    defaultFreight: numeric({ precision: 10, scale: 2, mode: 'number' }).notNull(),
    position: integer().notNull().unique(),
  },
  (table) => [
    check('customs_code_10_digits', sql`${table.customsCode} ~ '^[0-9]{10}$'`),
    check('prices_not_negative', sql`${table.defaultPrice} >= 0 and ${table.defaultFreight} >= 0`),
  ],
);

export type Source = { name: string; url: string };

export const dutyRates = pgTable(
  'duty_rates',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    simProductId: integer()
      .notNull()
      .references(() => simProducts.id),
    country: text().$type<Country>().notNull(),
    rateToday: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
    rateWithDeal: numeric({ precision: 5, scale: 2, mode: 'number' }).notNull(),
    reason: text().notNull(),
    sources: jsonb().$type<Source[]>().notNull(),
    /** Empty after a change, until a person has checked the new rate [S7]. */
    checkedOn: date(),
  },
  (table) => [
    unique('one_rate_per_product_and_country').on(table.simProductId, table.country),
    check(
      'known_country',
      sql`${table.country} in ('India', 'China', 'Vietnam', 'Bangladesh', 'Pakistan')`,
    ),
    check('rate_today_percent', sql`${table.rateToday} between 0 and 100`),
    check('rate_with_deal_percent', sql`${table.rateWithDeal} between 0 and 100`),
  ],
);
