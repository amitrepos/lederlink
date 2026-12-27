import { and, asc, desc, eq, exists, inArray, isNull, not, type SQL, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { byUrgency, progress, type Stage, type Status, todayInBerlin } from '@/domain/progress';
import { currentDb } from '../db/client';
import {
  brands,
  factories,
  files,
  imports,
  orders,
  orderStages,
  productTypes,
  updates,
} from '../db/schema';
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
const SOURCE = { importedFrom: imports.sourceName };

/** What each user type reads from the database. Hidden names are never even fetched [P2, P4]. */
const COLUMNS = {
  admin: { ...EVERYONE, ...FACTORY, ...BRAND, ...SOURCE },
  operations: { ...EVERYONE, ...FACTORY, ...BRAND, ...SOURCE },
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
  importedFrom?: string | null;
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
    .leftJoin(imports, eq(orders.importId, imports.id))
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

/** Without pages, for exports and reports. The newest first. */
export const listAllOrders = async (user: SessionUser): Promise<OrderView[]> =>
  withStages(await visible(user, undefined));

/** Orders in progress, the most urgent first [O5]. */
export async function listOrders(
  user: SessionUser,
  page = 1,
): Promise<OrderList & { all: OrderView[] }> {
  const all = await withStages(await visible(user, unfinished()));
  all.sort((a, b) => byUrgency(a.progress, b.progress));
  return {
    orders: all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    all,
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
  /** Keys of its photos [U1]. */
  photos: string[];
};

/** Only for updates that were already found for this user. */
export async function photoKeys(updateIds: number[]) {
  const rows = await currentDb()
    .select({ updateId: files.updateId, key: files.key })
    .from(files)
    .where(inArray(files.updateId, updateIds))
    .orderBy(asc(files.id));
  return (id: number) => rows.filter(({ updateId }) => updateId === id).map(({ key }) => key);
}

export const listUpdates = async (user: SessionUser, order: OrderView) =>
  (await updatesByOrder(user, [order]))(order);

/**
 * The newest first. Brands get verified updates only, without anything about the check [P3].
 * Reads the updates of all these orders at once.
 */
export async function updatesByOrder(
  user: SessionUser,
  list: OrderView[],
): Promise<(order: OrderView) => UpdateView[]> {
  const isBrand = user.userType === 'brand';
  const verifiedOnly = isBrand ? eq(updates.state, 'verified') : undefined;
  const rows = await currentDb()
    .select({
      id: updates.id,
      orderId: updates.orderId,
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
    .where(
      and(
        ownOnly(user),
        inArray(
          updates.orderId,
          list.map(({ id }) => id),
        ),
        verifiedOnly,
      ),
    )
    .orderBy(desc(updates.id));
  const photosOf = await photoKeys(rows.map(({ id }) => id));
  // Gaps in the numbers, or a link to an earlier version, would show that there are hidden updates.
  return (order) =>
    rows
      .flatMap(({ orderId, ...row }) => (orderId === order.id ? [row] : []))
      .map((row, index) => ({
        ...row,
        photos: photosOf(row.id),
        ...(isBrand && { id: index, replacesUpdateId: null }),
      }));
}
