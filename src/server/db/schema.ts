import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgSequence,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type { UserType } from '@/domain/access';
import type { Country } from '@/domain/landed-cost';

/** Bags, shoes and so on. Each type has its own stage list [O3]. */
export const productTypes = pgTable('product_types', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
});

/** The stages a new order starts with. Running orders have their own copy [O2, O3, O4]. */
export const stageTemplates = pgTable(
  'stage_templates',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    productTypeId: integer()
      .notNull()
      .references(() => productTypes.id),
    name: text().notNull(),
    position: integer().notNull(),
    /** Days after the start date of the order. */
    plannedDay: integer().notNull(),
  },
  (table) => [
    unique('one_template_per_position').on(table.productTypeId, table.position),
    check('planned_day_range', sql`${table.plannedDay} between 0 and 1000`),
  ],
);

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

/** Short texts on the public website that admins can change, such as the news about the deal. */
export const pageTexts = pgTable('page_texts', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  text: text().notNull(),
});

const id = () => integer().primaryKey().generatedAlwaysAsIdentity();
const moment = () => timestamp({ withTimezone: true });

export const brands = pgTable('brands', {
  id: id(),
  name: text().notNull().unique(),
  country: text().notNull(),
  contactName: text().notNull().default(''),
  contactEmail: text().notNull().default(''),
  active: boolean().notNull().default(true),
});

export const suppliers = pgTable('suppliers', {
  id: id(),
  name: text('company_name').notNull().unique(),
  country: text().notNull(),
  contactName: text().notNull().default(''),
  contactPhone: text().notNull().default(''),
  active: boolean().notNull().default(true),
});

/** A brand sees only the city and country, never the name [P2]. */
export const factories = pgTable(
  'factories',
  {
    id: id(),
    supplierId: integer()
      .notNull()
      .references(() => suppliers.id),
    name: text().notNull(),
    city: text().notNull(),
    country: text().notNull(),
    active: boolean().notNull().default(true),
  },
  (table) => [unique('one_factory_name_per_supplier').on(table.supplierId, table.name)],
);

export const users = pgTable(
  'users',
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull().unique(),
    /** Empty until the person has used the invitation. */
    passwordHash: text(),
    userType: text().$type<UserType>().notNull(),
    brandId: integer().references(() => brands.id),
    supplierId: integer().references(() => suppliers.id),
    disabledAt: moment(),
    createdAt: moment().notNull().defaultNow(),
  },
  (table) => [
    check('email_lower_case', sql`${table.email} = lower(${table.email})`),
    // Staff belong to no company, everyone else to exactly one [A1].
    check(
      'company_fits_user_type',
      sql`case ${table.userType}
        when 'admin' then ${table.brandId} is null and ${table.supplierId} is null
        when 'operations' then ${table.brandId} is null and ${table.supplierId} is null
        when 'brand' then ${table.brandId} is not null and ${table.supplierId} is null
        when 'supplier' then ${table.brandId} is null and ${table.supplierId} is not null
        else false end`,
    ),
  ],
);

export const orderNumbers = pgSequence('order_numbers', { startWith: 3001 });

/** One product at one factory per order. Cancelled, never deleted. */
export const orders = pgTable(
  'orders',
  {
    id: id(),
    orderNumber: text()
      .notNull()
      .unique()
      .default(sql`'LL-' || nextval('order_numbers')`),
    brandId: integer()
      .notNull()
      .references(() => brands.id),
    factoryId: integer()
      .notNull()
      .references(() => factories.id),
    productTypeId: integer()
      .notNull()
      .references(() => productTypes.id),
    brandPoNumber: text().notNull().default(''),
    item: text().notNull(),
    quantity: integer().notNull(),
    startDate: date().notNull(),
    state: text().$type<'active' | 'cancelled'>().notNull().default('active'),
    createdBy: integer()
      .notNull()
      .references(() => users.id),
    createdAt: moment().notNull().defaultNow(),
  },
  (table) => [
    check('quantity_above_zero', sql`${table.quantity} > 0`),
    check('known_state', sql`${table.state} in ('active', 'cancelled')`),
    index().on(table.brandId),
    index().on(table.factoryId),
  ],
);

/** The order's own copy of its stages, so later changes to the list do not touch it [O4]. */
export const orderStages = pgTable(
  'order_stages',
  {
    id: id(),
    orderId: integer()
      .notNull()
      .references(() => orders.id),
    name: text().notNull(),
    position: integer().notNull(),
    plannedDate: date().notNull(),
    /** Empty until staff have verified it [U4]. */
    completedOn: date(),
  },
  (table) => [
    unique('one_stage_per_position').on(table.orderId, table.position),
    unique('stage_with_its_order').on(table.id, table.orderId),
  ],
);

/** What suppliers report. A brand sees it only once it is verified [U2, P3]. */
export const updates = pgTable(
  'updates',
  {
    id: id(),
    orderId: integer().notNull(),
    orderStageId: integer().notNull(),
    note: text().notNull(),
    completesStage: boolean().notNull(),
    happenedOn: date().notNull(),
    state: text().$type<'pending' | 'verified' | 'returned'>().notNull().default('pending'),
    submittedBy: integer()
      .notNull()
      .references(() => users.id),
    submittedAt: moment().notNull().defaultNow(),
    reviewedBy: integer().references(() => users.id),
    reviewedAt: moment(),
    returnReason: text(),
    /** The returned update that this one corrects. Each can be corrected once. */
    replacesUpdateId: integer().unique(),
  },
  (table) => [
    // The stage must belong to the same order.
    foreignKey({
      name: 'update_stage_of_same_order',
      columns: [table.orderStageId, table.orderId],
      foreignColumns: [orderStages.id, orderStages.orderId],
    }),
    foreignKey({
      name: 'update_replaces_update',
      columns: [table.replacesUpdateId],
      foreignColumns: [table.id],
    }),
    check(
      'review_fits_state',
      sql`case ${table.state}
        when 'pending' then ${table.reviewedBy} is null and ${table.returnReason} is null
        when 'verified' then ${table.reviewedBy} is not null and ${table.returnReason} is null
        when 'returned' then ${table.reviewedBy} is not null and ${table.returnReason} <> ''
          and ${table.returnReason} is not null
        else false end`,
    ),
    uniqueIndex('one_open_completion_per_stage')
      .on(table.orderStageId)
      .where(sql`${table.completesStage} and ${table.state} = 'pending'`),
    index().on(table.orderId),
  ],
);

/** Only added to. A database rule refuses changes and deletion [U5]. */
export const auditLog = pgTable('audit_log', {
  id: id(),
  userId: integer().references(() => users.id),
  action: text().notNull(),
  tableName: text().notNull(),
  rowId: integer().notNull(),
  before: jsonb().$type<Record<string, unknown>>(),
  after: jsonb().$type<Record<string, unknown>>(),
  createdAt: moment().notNull().defaultNow(),
});

// Tokens and addresses are stored scrambled, so a stolen copy of the database opens nothing.
export const sessions = pgTable(
  'sessions',
  {
    idHash: text().primaryKey(),
    userId: integer()
      .notNull()
      .references(() => users.id),
    expiresAt: moment().notNull(),
  },
  (table) => [index().on(table.userId)],
);

export const oneTimeLinks = pgTable(
  'one_time_links',
  {
    tokenHash: text().primaryKey(),
    userId: integer()
      .notNull()
      .references(() => users.id),
    purpose: text().$type<'invitation' | 'reset'>().notNull(),
    expiresAt: moment().notNull(),
    usedAt: moment(),
  },
  (table) => [
    check('known_purpose', sql`${table.purpose} in ('invitation', 'reset')`),
    index().on(table.userId),
  ],
);

export const loginAttempts = pgTable(
  'login_attempts',
  {
    id: id(),
    emailHash: text().notNull(),
    addressHash: text().notNull(),
    attemptedAt: moment().notNull().defaultNow(),
    successful: boolean().notNull().default(false),
  },
  (table) => [
    index().on(table.emailHash, table.attemptedAt),
    index().on(table.addressHash, table.attemptedAt),
  ],
);
