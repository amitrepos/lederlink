import { and, desc, eq, type SQL, sql } from 'drizzle-orm';
import { currentDb } from '../db/client';
import { brands, factories, orders, productTypes } from '../db/schema';
import { allow, type SessionUser } from './allow';

/** Nothing for staff. For others, only their own orders: no company means no orders [P1]. */
function ownOnly(user: SessionUser): SQL | undefined {
  if (allow(user, 'seeOrders') === 'all') return undefined;
  return user.userType === 'brand'
    ? sql`${orders.brandId} = ${user.brandId}`
    : sql`${factories.supplierId} = ${user.supplierId}`;
}

const EVERYONE = {
  orderNumber: orders.orderNumber,
  item: orders.item,
  quantity: orders.quantity,
  productType: productTypes.name,
  startDate: orders.startDate,
  state: orders.state,
  city: factories.city,
  country: factories.country,
};
const FACTORY = { factory: factories.name };
const BRAND = { brand: brands.name, poNumber: orders.brandPoNumber };

/** What each user type reads from the database. Hidden names are never even fetched [P2, P4]. */
const COLUMNS = {
  admin: { ...EVERYONE, ...FACTORY, ...BRAND },
  operations: { ...EVERYONE, ...FACTORY, ...BRAND },
  supplier: { ...EVERYONE, ...FACTORY },
  brand: { ...EVERYONE, ...BRAND },
};

export type OrderView = {
  orderNumber: string;
  item: string;
  quantity: number;
  productType: string;
  startDate: string;
  state: 'active' | 'cancelled';
  city: string;
  country: string;
  factory?: string;
  brand?: string;
  poNumber?: string;
};

const visible = (user: SessionUser, only?: SQL): Promise<OrderView[]> =>
  currentDb()
    .select(COLUMNS[user.userType])
    .from(orders)
    .innerJoin(brands, eq(orders.brandId, brands.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .innerJoin(productTypes, eq(orders.productTypeId, productTypes.id))
    .where(and(ownOnly(user), only))
    .orderBy(desc(orders.id));

export const listOrders = (user: SessionUser) => visible(user);

/** Someone else's order looks the same as one that does not exist [P1]. */
export async function findOrder(user: SessionUser, number: string): Promise<OrderView | undefined> {
  return (await visible(user, eq(orders.orderNumber, number)))[0];
}
