import { and, asc, count, eq, min, notExists, sql } from 'drizzle-orm';
import type { Value } from '@/domain/csv';
import { byUrgency, statusFor } from '@/domain/progress';
import { allow, type SessionUser } from './access/allow';
import { listAllOrders, listOrders, type OrderView, updatesByOrder } from './access/orders';
import { currentDb } from './db/client';
import { brands, factories, files, orders, suppliers, updates } from './db/schema';

/** The same orders and columns as on screen, because it uses the same permission layer [E1]. */
export async function exportOrders(user: SessionUser): Promise<Value[][]> {
  allow(user, 'exportOrders');
  const list = await listAllOrders(user);
  const columns: [string, (order: OrderView) => Value | undefined][] = [
    ['Order', (order) => order.orderNumber],
    ['Item', (order) => order.item],
    ['Quantity', (order) => order.quantity],
    ['Product type', (order) => order.productType],
    ['Brand', (order) => order.brand],
    ['Purchase order number', (order) => order.poNumber],
    ['Factory', (order) => order.factory],
    ['City', (order) => order.city],
    ['Country', (order) => order.country],
    ['Status', (order) => (order.state === 'cancelled' ? 'cancelled' : order.progress.status)],
    ['Days late', (order) => (order.state === 'cancelled' ? 0 : order.progress.delay)],
    ['Present stage', (order) => order.progress.next?.name ?? ''],
    ['Start date', (order) => order.startDate],
    ['Planned shipping', (order) => order.stages.at(-1)!.plannedDate],
    ['Expected shipping', (order) => order.progress.shipping],
  ];
  // A column the user may not see is never read from the database, so it is missing everywhere.
  const visible = columns.filter(
    ([name, read]) => list.some((order) => read(order) !== undefined) || name === 'Order',
  );
  return [
    visible.map(([name]) => name),
    ...list.map((order) => visible.map(([, read]) => read(order)!)),
  ];
}

export async function brandChoices(user: SessionUser) {
  if (allow(user, 'seeBrandReport') !== 'all') return [];
  return currentDb()
    .select({ id: brands.id, name: brands.name })
    .from(brands)
    .orderBy(asc(brands.name));
}

/**
 * All orders of one brand with their verified updates [E2]. Staff get exactly what the brand
 * sees, so they can send it on, the most urgent first: no factory names, nothing unverified [P2, P3].
 */
export async function brandReport(user: SessionUser, chosen: number | undefined) {
  const brandId = allow(user, 'seeBrandReport') === 'all' ? chosen : user.brandId;
  const [brand] = await currentDb()
    .select({ name: brands.name })
    .from(brands)
    .where(eq(brands.id, brandId ?? 0));
  if (!brand) return undefined;
  const asBrand: SessionUser = { ...user, userType: 'brand', brandId: brandId!, supplierId: null };
  const list = (await listAllOrders(asBrand)).filter(({ state }) => state === 'active');
  list.sort((a, b) => byUrgency(a.progress, b.progress));
  const updatesOf = await updatesByOrder(asBrand, list);
  return {
    brand: brand.name,
    orders: list.map((order) => ({ order, updates: updatesOf(order) })),
  };
}

/** For staff: what needs attention today [E3, R2]. */
export async function internalReport(user: SessionUser) {
  allow(user, 'seeInternalReport');
  const db = currentDb();
  const [{ all: running }, owners, [waiting], withoutSample] = await Promise.all([
    listOrders(user),
    db
      .select({ orderId: orders.id, supplier: suppliers.name })
      .from(orders)
      .innerJoin(factories, eq(orders.factoryId, factories.id))
      .innerJoin(suppliers, eq(factories.supplierId, suppliers.id)),
    db
      .select({ number: count(), oldest: min(updates.submittedAt) })
      .from(updates)
      .innerJoin(orders, eq(updates.orderId, orders.id))
      .where(and(eq(updates.state, 'pending'), eq(orders.state, 'active'))),
    db
      .select({ orderNumber: orders.orderNumber, item: orders.item })
      .from(orders)
      .where(
        and(
          eq(orders.state, 'active'),
          notExists(
            db
              .select({ one: sql`1` })
              .from(files)
              .where(and(eq(files.orderId, orders.id), eq(files.kind, 'sample_report'))),
          ),
        ),
      )
      .orderBy(asc(orders.id)),
  ]);
  const supplierOf = new Map(owners.map(({ orderId, supplier }) => [orderId, supplier]));
  const bySupplier = Map.groupBy(running, ({ id }) => supplierOf.get(id)!);
  return {
    behind: running.filter(({ progress }) => statusFor(progress.delay) !== 'on track'),
    suppliers: [...bySupplier]
      .map(([supplier, list]) => {
        const delays = list.map(({ progress }) => progress.delay);
        return {
          supplier,
          orders: list.length,
          behind: delays.filter((days) => days > 0).length,
          averageDelay: Math.round(delays.reduce((sum, days) => sum + days, 0) / list.length),
          longestDelay: Math.max(...delays),
        };
      })
      .sort((a, b) => b.averageDelay - a.averageDelay || a.supplier.localeCompare(b.supplier)),
    waiting: waiting!,
    withoutSample,
  };
}
