import { and, asc, eq, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { type FormState, OUTDATED } from '@/domain/form';
import { addDays, mentions, todayInBerlin } from '@/domain/progress';
import { allow, type SessionUser } from './access/allow';
import { currentDb, type Transaction } from './db/client';
import {
  brands,
  factories,
  files,
  orders,
  orderStages,
  productTypes,
  stageTemplates,
  suppliers,
  updates,
} from './db/schema';
import { record } from './history';
import { stamp } from './tokens';

const choice = (what: string) =>
  z.coerce
    .number({ error: `Choose ${what}` })
    .int()
    .positive(`Choose ${what}`);
const MOST_DAYS_AWAY = 730;
export const FAR_AWAY = 'The start date is more than two years away';
export const isNear = (day: string) => {
  const today = todayInBerlin();
  return day >= addDays(today, -MOST_DAYS_AWAY) && day <= addDays(today, MOST_DAYS_AWAY);
};
export const details = {
  item: z.string().trim().min(1, 'Enter the item').max(200, 'The item is too long'),
  brandPoNumber: z.string().trim().max(100, 'The purchase order number is too long').default(''),
  quantity: z.coerce
    .number({ error: 'Enter the quantity as a whole number' })
    .int('Enter the quantity as a whole number')
    .min(1, 'The quantity must be above zero')
    .max(10_000_000, 'The quantity is too high'),
  startDate: z.iso.date('Enter the start date').refine(isNear, FAR_AWAY),
};
/** An order that exists may keep an old start date, but not move to one. */
export const anyDate = z.iso.date('Enter the start date');
const newOrder = z.object({
  ...details,
  brandId: choice('a brand'),
  factoryId: choice('a factory'),
  productTypeId: choice('a product type'),
});
/** Brand and factory are left out of the form once the supplier has reported something. */
const changedOrder = z.object({
  ...details,
  startDate: anyDate,
  brandId: choice('a brand').optional(),
  factoryId: choice('a factory').optional(),
  seen: z.string().optional(),
});

/** What staff can choose from. Switched-off companies appear only on orders that have them. */
export async function orderChoices(
  user: SessionUser,
  current: { brandId: number; factoryId: number } = { brandId: 0, factoryId: 0 },
) {
  allow(user, 'editOrders');
  const db = currentDb();
  const [brandList, factoryList, typeList] = await Promise.all([
    db
      .select({ id: brands.id, name: brands.name })
      .from(brands)
      .where(or(brands.active, eq(brands.id, current.brandId)))
      .orderBy(asc(brands.name)),
    db
      .select({
        id: factories.id,
        name: sql<string>`${factories.name} || ', ' || ${factories.city} || ' (' || ${suppliers.name} || ')'`,
      })
      .from(factories)
      .innerJoin(suppliers, eq(factories.supplierId, suppliers.id))
      .where(or(and(factories.active, suppliers.active), eq(factories.id, current.factoryId)))
      .orderBy(asc(suppliers.name), asc(factories.name)),
    db.select().from(productTypes).orderBy(asc(productTypes.name)),
  ]);
  return { brands: brandList, factories: factoryList, productTypes: typeList };
}
export type OrderChoices = Awaited<ReturnType<typeof orderChoices>>;

const HISTORY = {
  item: orders.item,
  quantity: orders.quantity,
  brandId: orders.brandId,
  factoryId: orders.factoryId,
  brandPoNumber: orders.brandPoNumber,
  startDate: orders.startDate,
};

/** A company that is switched off gets no new orders. */
export async function problemWith(
  tx: Transaction,
  { brandId, factoryId }: { brandId?: number; factoryId?: number },
): Promise<string | undefined> {
  if (brandId !== undefined) {
    const found = await tx
      .select({ id: brands.id })
      .from(brands)
      .where(and(eq(brands.id, brandId), brands.active));
    if (found.length === 0) return 'Choose an active brand';
  }
  if (factoryId !== undefined) {
    const found = await tx
      .select({ id: factories.id })
      .from(factories)
      .innerJoin(suppliers, eq(factories.supplierId, suppliers.id))
      .where(and(eq(factories.id, factoryId), factories.active, suppliers.active));
    if (found.length === 0) return 'Choose an active factory';
  }
  return undefined;
}

/** Brand and supplier both read the item, and the brand reads its purchase order number [P2, P4]. */
export async function nameCheck(
  tx: Transaction,
  companies: { brandId: number; factoryId: number },
) {
  const [brand] = await tx
    .select({ name: brands.name })
    .from(brands)
    .where(eq(brands.id, companies.brandId));
  const [factory] = await tx
    .select({ name: factories.name, supplier: suppliers.name })
    .from(factories)
    .innerJoin(suppliers, eq(factories.supplierId, suppliers.id))
    .where(eq(factories.id, companies.factoryId));
  const maker = [factory!.name, factory!.supplier];
  return (order: { item: string; brandPoNumber: string }): string | undefined => {
    if (mentions(order.item, [brand!.name, ...maker]))
      return 'Leave the brand, factory and supplier name out of the item, because both sides read it';
    if (mentions(order.brandPoNumber, maker))
      return 'Leave the factory and supplier name out of the purchase order number';
    return undefined;
  };
}

export type Created = { error: string } | { orderNumber: string; error?: undefined };

/** Inside a transaction, so an import can add many orders together. */
export async function addOrder(
  tx: Transaction,
  user: SessionUser,
  values: z.infer<typeof newOrder> & { importId?: number },
): Promise<Created> {
  const problem = (await problemWith(tx, values)) ?? (await nameCheck(tx, values))(values);
  if (problem) return { error: problem };
  const template = await tx
    .select()
    .from(stageTemplates)
    .where(eq(stageTemplates.productTypeId, values.productTypeId))
    .orderBy(asc(stageTemplates.position));
  if (template.length === 0) return { error: 'Choose a product type that has stages' };
  const [order] = await tx
    .insert(orders)
    .values({ ...values, createdBy: user.id })
    .returning({ id: orders.id, orderNumber: orders.orderNumber, ...HISTORY });
  const { id, orderNumber, ...after } = order!;
  await tx.insert(orderStages).values(
    template.map(({ name, position, plannedDay }) => ({
      orderId: id,
      name,
      position,
      plannedDate: addDays(values.startDate, plannedDay),
    })),
  );
  await record(tx, {
    userId: user.id,
    action: `Created order ${orderNumber}`,
    tableName: 'orders',
    rowId: id,
    after,
  });
  return { orderNumber };
}

/** Copies the present stages of the product type into the order [O1, O4]. */
export async function createOrder(user: SessionUser, form: unknown): Promise<Created> {
  allow(user, 'editOrders');
  const { success, data, error } = newOrder.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  return currentDb().transaction((tx) => addOrder(tx, user, data));
}

/** Then brand and factory stay: a new company would see earlier reports and shared documents. */
const isFixed = async (tx: Pick<Transaction, 'select'>, orderId: number) => {
  const [update] = await tx
    .select({ id: updates.id })
    .from(updates)
    .where(eq(updates.orderId, orderId))
    .limit(1);
  const [file] = await tx
    .select({ id: files.id })
    .from(files)
    .where(eq(files.orderId, orderId))
    .limit(1);
  return Boolean(update ?? file);
};

export async function orderToEdit(user: SessionUser, orderNumber: string) {
  allow(user, 'editOrders');
  const db = currentDb();
  const [order] = await db
    .select({ id: orders.id, state: orders.state, values: HISTORY })
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber));
  if (!order) return undefined;
  const { id, state, values } = order;
  return {
    orderNumber,
    state,
    ...values,
    isFixed: await isFixed(db, id),
    seen: stamp(values),
  };
}

const UNKNOWN = { error: 'This order no longer exists' };
const CANCELLED = { error: 'This order is cancelled' };

/** Locks the order, so two changes at the same moment happen one after the other. */
const lock = async (tx: Transaction, orderNumber: string) =>
  (
    await tx.select().from(orders).where(eq(orders.orderNumber, orderNumber)).for('no key update')
  )[0];

/**
 * A new start date moves all planned dates with it. Brand and factory cannot change after the
 * first update, because the new company would see what the earlier one reported [P1].
 */
export async function updateOrder(
  user: SessionUser,
  orderNumber: string,
  form: unknown,
): Promise<FormState> {
  allow(user, 'editOrders');
  const { success, data, error } = changedOrder.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  return currentDb().transaction((tx) => changeOrder(tx, user, orderNumber, data));
}

/** Inside a transaction, so an import can change many orders together. */
export async function changeOrder(
  tx: Transaction,
  user: SessionUser,
  orderNumber: string,
  data: z.infer<typeof changedOrder>,
): Promise<FormState> {
  const order = await lock(tx, orderNumber);
  if (!order) return UNKNOWN;
  if (order.state === 'cancelled') return CANCELLED;
  const here = eq(orders.id, order.id);
  const [before] = await tx.select(HISTORY).from(orders).where(here);
  const { seen, brandId = order.brandId, factoryId = order.factoryId, ...values } = data;
  if (seen !== undefined && seen !== stamp(before)) return OUTDATED;
  // An old order keeps its date, so everything else about it can still be corrected.
  if (data.startDate !== order.startDate && !isNear(data.startDate)) return { error: FAR_AWAY };
  const moved = {
    brandId: brandId === order.brandId ? undefined : brandId,
    factoryId: factoryId === order.factoryId ? undefined : factoryId,
  };
  if ((moved.brandId || moved.factoryId) && (await isFixed(tx, order.id)))
    return {
      error:
        'Brand and factory cannot change after the first update or document. Cancel this order and create a new one',
    };
  const problem =
    (await problemWith(tx, moved)) ?? (await nameCheck(tx, { brandId, factoryId }))(values);
  if (problem) return { error: problem };

  const [after] = await tx
    .update(orders)
    .set({ ...values, brandId, factoryId })
    .where(here)
    .returning(HISTORY);
  await tx
    .update(orderStages)
    .set({
      plannedDate: sql`${orderStages.plannedDate} + (${data.startDate}::date - ${order.startDate}::date)`,
    })
    .where(eq(orderStages.orderId, order.id));
  await record(tx, {
    userId: user.id,
    action: `Changed order ${orderNumber}`,
    tableName: 'orders',
    rowId: order.id,
    before,
    after,
  });
  return { done: 'Saved' };
}

/** Orders are cancelled, never deleted, and an admin can undo it. */
export async function setCancelled(
  user: SessionUser,
  orderNumber: string,
  cancelled: boolean,
): Promise<FormState> {
  allow(user, 'cancelOrders');
  return currentDb().transaction(async (tx) => {
    const order = await lock(tx, orderNumber);
    if (!order) return UNKNOWN;
    await tx
      .update(orders)
      .set({ state: cancelled ? 'cancelled' : 'active' })
      .where(eq(orders.id, order.id));
    await record(tx, {
      userId: user.id,
      action: `${cancelled ? 'Cancelled' : 'Reopened'} order ${orderNumber}`,
      tableName: 'orders',
      rowId: order.id,
    });
    return { done: cancelled ? 'The order is cancelled' : 'The order is active again' };
  });
}
