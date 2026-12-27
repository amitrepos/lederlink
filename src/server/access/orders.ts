import { and, asc, desc, eq, exists, inArray, isNull, not, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { byUrgency, progress, type Stage, type Status, todayInBerlin } from '@/domain/progress';
import { currentDb } from '../db/client';
import { brands, factories, orders, orderStages, productTypes, updates } from '../db/schema';
import { allow, type SessionUser } from './allow';

/** Nothing for staff. For others, only their own orders: no company means no orders [P1]. */
export function ownOnly(user: SessionUser): SQL | undefined {
  if (allow(user, 'seeOrders') === 'all') return undefined;
  return user.userType === 'brand'
    ? sql`${orders.brandId} = ${user.brandId}`
    : sql`${factories.supplierId} = ${user.supplierId}`;
}

const EVERYONE = {
  id: orders.id,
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

export type OrderStage = Stage & { id: number };
type OrderRow = {
  id: number;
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
export type OrderView = OrderRow & {
  stages: OrderStage[];
  progress: ReturnType<typeof progress<OrderStage>>;
};

const visible = (user: SessionUser, only: SQL | undefined) =>
  currentDb()
    .select(COLUMNS[user.userType])
    .from(orders)
    .innerJoin(brands, eq(orders.brandId, brands.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .innerJoin(productTypes, eq(orders.productTypeId, productTypes.id))
    .where(and(ownOnly(user), only))
    .orderBy(desc(orders.id))
    .$dynamic();

async function withStages(rows: OrderRow[]): Promise<OrderView[]> {
  const all = await currentDb()
    .select()
    .from(orderStages)
    .where(
      inArray(
        orderStages.orderId,
        rows.map((order) => order.id),
      ),
    )
    .orderBy(asc(orderStages.position));
  const today = todayInBerlin();
  return rows.map((order) => {
    const stages = all
      .filter((stage) => stage.orderId === order.id)
      .map(({ id, name, plannedDate, completedOn }) => ({ id, name, plannedDate, completedOn }));
    return { ...order, stages, progress: progress(stages, today) };
  });
}

const unfinished = () =>
  and(
    eq(orders.state, 'active'),
    exists(
      currentDb()
        .select({ id: orderStages.id })
        .from(orderStages)
        .where(and(eq(orderStages.orderId, orders.id), isNull(orderStages.completedOn))),
    ),
  )!;

export const PAGE_SIZE = 50;
export type OrderList = {
  orders: OrderView[];
  /** Of all orders in progress, not only of this page. Empty for finished ones. */
  statuses: Status[];
  hasMore: boolean;
};

/** Orders in progress, the most urgent first [O5]. */
export async function listOrders(user: SessionUser, page = 1): Promise<OrderList> {
  const all = await withStages(await visible(user, unfinished()));
  all.sort((a, b) => byUrgency(a.progress, b.progress));
  return {
    orders: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    statuses: all.map((order) => order.progress.status),
    hasMore: all.length > page * PAGE_SIZE,
  };
}

/** Shipped and cancelled orders, the newest first. This list keeps growing, so it is read in parts. */
export async function listFinishedOrders(user: SessionUser, page = 1): Promise<OrderList> {
  const rows = await visible(user, not(unfinished()))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);
  return {
    orders: await withStages(rows.slice(0, PAGE_SIZE)),
    statuses: [],
    hasMore: rows.length > PAGE_SIZE,
  };
}

/** Someone else's order looks the same as one that does not exist [P1]. */
export async function findOrder(user: SessionUser, number: string): Promise<OrderView | undefined> {
  return (await withStages(await visible(user, eq(orders.orderNumber, number))))[0];
}

/** Orders with an update that was sent back and not corrected yet. Only suppliers can do that [U3]. */
export async function listToCorrect(user: SessionUser) {
  allow(user, 'sendUpdates');
  const corrections = alias(updates, 'corrections');
  return currentDb()
    .selectDistinct({ orderNumber: orders.orderNumber, item: orders.item })
    .from(updates)
    .innerJoin(orders, eq(updates.orderId, orders.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .leftJoin(corrections, eq(corrections.replacesUpdateId, updates.id))
    .where(
      and(
        ownOnly(user),
        eq(orders.state, 'active'),
        eq(updates.state, 'returned'),
        isNull(corrections.id),
      ),
    )
    .orderBy(asc(orders.orderNumber));
}

export type UpdateView = {
  id: number;
  stage: string;
  note: string;
  completesStage: boolean;
  happenedOn: string;
  state: 'pending' | 'verified' | 'returned';
  returnReason: string | null;
  replacesUpdateId: number | null;
};

/** The newest first. Brands get verified updates only, without anything about the check [P3]. */
export async function listUpdates(user: SessionUser, order: OrderView): Promise<UpdateView[]> {
  const isBrand = user.userType === 'brand';
  const verifiedOnly = isBrand ? eq(updates.state, 'verified') : undefined;
  const rows = await currentDb()
    .select({
      id: updates.id,
      stage: orderStages.name,
      note: updates.note,
      completesStage: updates.completesStage,
      happenedOn: updates.happenedOn,
      state: updates.state,
      returnReason: updates.returnReason,
      replacesUpdateId: updates.replacesUpdateId,
    })
    .from(updates)
    .innerJoin(orderStages, eq(updates.orderStageId, orderStages.id))
    .innerJoin(orders, eq(updates.orderId, orders.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .where(and(ownOnly(user), eq(updates.orderId, order.id), verifiedOnly))
    .orderBy(desc(updates.id));
  // Gaps in the numbers, or a link to an earlier version, would show that there are hidden updates.
  return isBrand ? rows.map((row, id) => ({ ...row, id, replacesUpdateId: null })) : rows;
}
