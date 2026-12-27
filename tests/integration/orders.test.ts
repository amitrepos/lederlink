import { setTimeout } from 'node:timers/promises';
import { asc, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, todayInBerlin } from '@/domain/progress';
import {
  findOrder,
  listFinishedOrders,
  listOrders,
  listToCorrect,
  listUpdates,
  PAGE_SIZE,
} from '@/server/access/orders';
import { currentDb, database } from '@/server/db/client';
import {
  auditLog,
  brands,
  factories,
  orders,
  orderStages,
  stageTemplates,
  suppliers,
  updates,
} from '@/server/db/schema';
import { createOrder, orderChoices, orderToEdit, setCancelled, updateOrder } from '@/server/orders';
import {
  countWaiting,
  listWaiting,
  returnUpdate,
  sendUpdate,
  verifyUpdate,
} from '@/server/updates';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addType, addUser } from './people';

/** The date stands still, so a run around midnight gives the same results. */
const NOW = Date.now();
const settings = () => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
};
beforeEach(settings);
afterAll(() => database(TEST_DATABASE_URL).close());

const TODAY = todayInBerlin(new Date(NOW));

async function world() {
  const [brand, otherBrand] = [await addBrand(), await addBrand()];
  const [supplier, otherSupplier] = [await addSupplier(), await addSupplier()];
  return {
    brand,
    otherBrand,
    supplier,
    otherSupplier,
    type: await addType(),
    admin: await addUser(),
    operations: await addUser({ userType: 'operations' }),
    brandUser: await addUser({ userType: 'brand', brandId: brand.id }),
    supplierUser: await addUser({ userType: 'supplier', supplierId: supplier.id }),
    otherSupplierUser: await addUser({ userType: 'supplier', supplierId: otherSupplier.id }),
  };
}
let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  settings();
  w = await world();
});

const order = (values?: Parameters<typeof addOrder>[3]) =>
  addOrder(w.brand.id, w.supplier.factory.id, w.admin.id, values);
type Order = Awaited<ReturnType<typeof order>>;

const send = (
  { orderNumber, stages }: Order,
  form: Record<string, unknown> = {},
  {
    stage = 0,
    replaces,
    user = w.supplierUser,
  }: { stage?: number; replaces?: number; user?: typeof w.admin } = {},
) =>
  sendUpdate(
    user,
    { orderNumber, stageId: stages[stage]!.id, replaces },
    { note: 'All pieces cut', happenedOn: TODAY, ...form },
  );
const SENT = { done: 'Sent. Lederlink checks it before the brand sees it.' };
const VERIFIED = { done: 'Verified. The brand can see it now.' };
const updatesOf = ({ id }: Order) =>
  currentDb().select().from(updates).where(eq(updates.orderId, id)).orderBy(asc(updates.id));
const newest = async (item: Order) => (await updatesOf(item)).at(-1)!;
const seen = async (user: typeof w.admin, { orderNumber }: Order) =>
  listUpdates(user, (await findOrder(w.admin, orderNumber))!);
const historyOf = async (tableName: string, rowId: number) =>
  (
    await currentDb()
      .select()
      .from(auditLog)
      .where(eq(auditLog.rowId, rowId))
      .orderBy(asc(auditLog.id))
  ).filter((entry) => entry.tableName === tableName);
const complete = async (item: Order, stage: number, happenedOn = TODAY) => {
  expect(await send(item, { completesStage: 'on', happenedOn }, { stage })).toEqual(SENT);
  expect(await verifyUpdate(w.operations, (await newest(item)).id)).toEqual(VERIFIED);
};

describe('creating orders [O1, O4]', () => {
  const form = (values: Record<string, unknown> = {}) => ({
    brandId: String(w.brand.id),
    factoryId: String(w.supplier.factory.id),
    productTypeId: String(w.type.id),
    item: ' City tote ',
    brandPoNumber: 'N-1',
    quantity: '900',
    startDate: TODAY,
    ...values,
  });

  it.each(['admin', 'operations'] as const)('%s creates one with its own stages', async (who) => {
    const result = await createOrder(w[who], form());
    const number = 'orderNumber' in result ? result.orderNumber : '';
    expect(number).toMatch(/^LL-\d{4,}$/);
    const created = (await findOrder(w.brandUser, number))!;
    expect(created).toMatchObject({
      item: 'City tote',
      quantity: 900,
      poNumber: 'N-1',
      state: 'active',
    });
    expect(
      created.stages.map(({ name, plannedDate, completedOn }) => [name, plannedDate, completedOn]),
    ).toEqual([
      ['Confirmed', TODAY, null],
      ['Cutting', addDays(TODAY, 10), null],
      ['Shipped', addDays(TODAY, 20), null],
    ]);
    expect(await historyOf('orders', created.id)).toMatchObject([
      {
        userId: w[who].id,
        action: `Created order ${number}`,
        after: { item: 'City tote', brandId: w.brand.id },
      },
    ]);
  });

  it('keeps its stages when the list changes later', async () => {
    const type = await addType();
    const result = await createOrder(w.admin, form({ productTypeId: type.id }));
    await currentDb().delete(stageTemplates).where(eq(stageTemplates.productTypeId, type.id));
    const number = 'orderNumber' in result ? result.orderNumber : '';
    expect((await findOrder(w.admin, number))!.stages).toHaveLength(3);
    expect(await createOrder(w.admin, form({ productTypeId: type.id }))).toEqual({
      error: 'Choose a product type that has stages',
    });
  });

  it.each([
    [{ item: ' ' }, 'Enter the item'],
    [{ item: 'x'.repeat(201) }, 'The item is too long'],
    [{ brandPoNumber: 'x'.repeat(101) }, 'The purchase order number is too long'],
    [{ quantity: '0' }, 'The quantity must be above zero'],
    [{ quantity: '1.5' }, 'Enter the quantity as a whole number'],
    [{ quantity: 'many' }, 'Enter the quantity as a whole number'],
    [{ quantity: '10000001' }, 'The quantity is too high'],
    [{ startDate: '2026-02-30' }, 'Enter the start date'],
    [{ startDate: addDays(TODAY, 731) }, 'The start date is more than two years away'],
    [{ startDate: addDays(TODAY, -731) }, 'The start date is more than two years away'],
    [{ brandId: '' }, 'Choose a brand'],
    [{ factoryId: 'x' }, 'Choose a factory'],
    [{ productTypeId: undefined }, 'Choose a product type'],
    [{ brandId: 999_999 }, 'Choose an active brand'],
    [{ factoryId: 999_999 }, 'Choose an active factory'],
  ])('refuses %j', async (values, error) => {
    expect(await createOrder(w.admin, form(values))).toEqual({ error });
  });

  it('switched-off companies get no new orders and are not offered', async () => {
    const [brand, supplier, half] = [
      await addBrand({ active: false }),
      await addSupplier({ active: false }),
      await addSupplier(),
    ];
    await currentDb()
      .update(factories)
      .set({ active: false })
      .where(eq(factories.id, half.factory.id));
    expect(await createOrder(w.admin, form({ brandId: brand.id }))).toEqual({
      error: 'Choose an active brand',
    });
    const offered = await orderChoices(w.operations);
    expect(offered.brands).toContainEqual({ id: w.brand.id, name: w.brand.name });
    expect(offered.brands.map(({ id }) => id)).not.toContain(brand.id);
    expect(offered.factories).toContainEqual({
      id: w.supplier.factory.id,
      name: `${w.supplier.factory.name}, Chennai (${w.supplier.name})`,
    });
    expect(offered.productTypes).toContainEqual(w.type);
    for (const { factory } of [supplier, half]) {
      expect(offered.factories.map(({ id }) => id)).not.toContain(factory.id);
      expect(await createOrder(w.admin, form({ factoryId: factory.id }))).toEqual({
        error: 'Choose an active factory',
      });
    }
    // An order that already has them still shows them.
    const current = await orderChoices(w.admin, {
      brandId: brand.id,
      factoryId: supplier.factory.id,
    });
    expect(current.brands.map(({ id }) => id)).toContain(brand.id);
    expect(current.factories.map(({ id }) => id)).toContain(supplier.factory.id);
  });
});

describe('names that must stay hidden [P2, P4]', () => {
  const values = (more: Record<string, unknown>) => ({
    item: 'Tote',
    quantity: 1,
    startDate: TODAY,
    brandId: w.brand.id,
    factoryId: w.supplier.factory.id,
    productTypeId: w.type.id,
    ...more,
  });

  it('are refused in the item, which brand and supplier both read', async () => {
    const existing = await order();
    for (const { name } of [w.brand, w.supplier, w.supplier.factory]) {
      const form = values({ item: `${name.toUpperCase()} city tote` });
      for (const result of [
        await createOrder(w.admin, form),
        await updateOrder(w.admin, existing.orderNumber, form),
      ])
        expect(result).toEqual({ error: expect.stringContaining('out of the item') });
    }
  });

  it('are checked again when the brand or factory changes', async () => {
    const existing = await order({ item: `Tote for ${w.otherBrand.name}` });
    const form = values({ item: existing.item, brandId: w.otherBrand.id });
    expect((await updateOrder(w.admin, existing.orderNumber, form)).error).toContain(
      'out of the item',
    );
  });

  it('a purchase order number may contain the brand, but not the maker', async () => {
    const poNumber = (name: string) => createOrder(w.admin, values({ brandPoNumber: `${name}-7` }));
    expect(await poNumber(w.brand.name)).toHaveProperty('orderNumber');
    for (const { name } of [w.supplier, w.supplier.factory])
      expect(await poNumber(name)).toEqual({
        error: 'Leave the factory and supplier name out of the purchase order number',
      });
  });
});

describe('changing orders [O1]', () => {
  const form = (values: Record<string, unknown> = {}) => ({
    item: 'New name',
    quantity: 10,
    startDate: TODAY,
    ...values,
  });

  it('moves all planned dates with the start date and records the change', async () => {
    const item = await order();
    await complete(item, 0);
    const later = addDays(TODAY, 7);
    expect(await updateOrder(w.operations, item.orderNumber, form({ startDate: later }))).toEqual({
      done: 'Saved',
    });
    const changed = (await findOrder(w.admin, item.orderNumber))!;
    expect(changed).toMatchObject({ item: 'New name', quantity: 10, startDate: later });
    expect(changed.stages.map(({ plannedDate }) => plannedDate)).toEqual([
      later,
      addDays(later, 10),
      addDays(later, 20),
    ]);
    expect(changed.stages[0]!.completedOn).toBe(TODAY);
    expect((await historyOf('orders', item.id)).at(-1)).toMatchObject({
      userId: w.operations.id,
      action: `Changed order ${item.orderNumber}`,
      before: { item: item.item, startDate: TODAY },
      after: { item: 'New name', startDate: later },
    });
  });

  it('an old order can be corrected, but not moved to another far away date', async () => {
    const item = await order();
    const old = addDays(TODAY, -900);
    await currentDb()
      .update(orders)
      .set({ startDate: old })
      .where(eq(orders.orderNumber, item.orderNumber));
    const save = (startDate: string) =>
      updateOrder(w.admin, item.orderNumber, form({ startDate, quantity: '120' }));
    expect(await save(old)).toEqual({ done: 'Saved' });
    expect(await findOrder(w.admin, item.orderNumber)).toMatchObject({
      quantity: 120,
      startDate: old,
    });
    for (const day of [addDays(old, 1), addDays(TODAY, 731)])
      expect(await save(day)).toEqual({ error: 'The start date is more than two years away' });
    expect(await save(addDays(TODAY, -730))).toEqual({ done: 'Saved' });
  });

  it('brand and factory can change only until the first update [P1]', async () => {
    const item = await order();
    const move = form({ brandId: w.otherBrand.id, factoryId: w.otherSupplier.factory.id });
    expect((await orderToEdit(w.admin, item.orderNumber))!.isFixed).toBe(false);
    expect(await updateOrder(w.admin, item.orderNumber, move)).toEqual({ done: 'Saved' });
    expect(await findOrder(w.supplierUser, item.orderNumber)).toBeUndefined();
    expect(await send(item)).toEqual({ error: 'This order no longer exists' });
    expect(await send(item, {}, { user: w.otherSupplierUser })).toEqual(SENT);
    expect((await orderToEdit(w.admin, item.orderNumber))!.isFixed).toBe(true);
    for (const back of [{ brandId: w.brand.id }, { factoryId: w.supplier.factory.id }])
      expect((await updateOrder(w.admin, item.orderNumber, form(back))).error).toContain(
        'cannot change after the first update',
      );
    expect(await updateOrder(w.admin, item.orderNumber, move), 'the same ones are fine').toEqual({
      done: 'Saved',
    });
  });

  it('does not undo what someone else saved in the meantime', async () => {
    const item = await order();
    const { seen } = (await orderToEdit(w.admin, item.orderNumber))!;
    const later = addDays(TODAY, 5);
    expect(
      await updateOrder(
        w.admin,
        item.orderNumber,
        form({ startDate: later, brandPoNumber: 'N-2', seen }),
      ),
    ).toEqual({ done: 'Saved' });
    expect(await updateOrder(w.operations, item.orderNumber, form({ quantity: 11, seen }))).toEqual(
      {
        error: 'Someone changed this in the meantime. Reload the page and try again',
      },
    );
    const now = (await orderToEdit(w.admin, item.orderNumber))!;
    expect(now).toMatchObject({ startDate: later, quantity: 10, brandPoNumber: 'N-2' });
    expect(
      await updateOrder(w.operations, item.orderNumber, form({ startDate: later, seen: now.seen })),
    ).toEqual({ done: 'Saved' });
  });

  it('waits for a first update that is being saved, and then keeps the factory [P1]', async () => {
    const item = await order();
    const move = form({ factoryId: w.otherSupplier.factory.id });
    let change: ReturnType<typeof updateOrder> | undefined;
    await currentDb().transaction(async (tx) => {
      await tx.select().from(orders).where(eq(orders.id, item.id)).for('no key update');
      change = updateOrder(w.admin, item.orderNumber, move);
      expect(await Promise.race([change, setTimeout(300, 'waiting')])).toBe('waiting');
      await tx.insert(updates).values({
        orderId: item.id,
        orderStageId: item.stages[0]!.id,
        note: 'First',
        completesStage: false,
        happenedOn: TODAY,
        submittedBy: w.supplierUser.id,
      });
    });
    expect((await change!).error).toContain('cannot change after the first update');
  });

  it('keeps a company that was switched off, but does not move to one', async () => {
    const [brand, supplier] = [await addBrand(), await addSupplier()];
    const item = await addOrder(brand.id, supplier.factory.id, w.admin.id);
    await currentDb().update(brands).set({ active: false }).where(eq(brands.id, brand.id));
    await currentDb().update(suppliers).set({ active: false }).where(eq(suppliers.id, supplier.id));
    const same = form({ brandId: brand.id, factoryId: supplier.factory.id });
    expect(await updateOrder(w.admin, item.orderNumber, same)).toEqual({ done: 'Saved' });
    const other = await order();
    expect(await updateOrder(w.admin, other.orderNumber, same)).toEqual({
      error: 'Choose an active brand',
    });
    expect(
      await updateOrder(w.admin, other.orderNumber, form({ factoryId: supplier.factory.id })),
    ).toEqual({ error: 'Choose an active factory' });
  });

  it('refuses mistakes, unknown and cancelled orders', async () => {
    const item = await order();
    expect(await updateOrder(w.admin, item.orderNumber, form({ quantity: -1 }))).toEqual({
      error: 'The quantity must be above zero',
    });
    expect(await updateOrder(w.admin, 'LL-0', form())).toEqual({
      error: 'This order no longer exists',
    });
    expect(await setCancelled(w.admin, 'LL-0', true)).toEqual({
      error: 'This order no longer exists',
    });
    expect(await orderToEdit(w.admin, 'LL-0')).toBeUndefined();
    expect(await setCancelled(w.admin, item.orderNumber, true)).toEqual({
      done: 'The order is cancelled',
    });
    expect(await updateOrder(w.admin, item.orderNumber, form())).toEqual({
      error: 'This order is cancelled',
    });
    expect(await setCancelled(w.admin, item.orderNumber, false)).toEqual({
      done: 'The order is active again',
    });
    expect(await updateOrder(w.admin, item.orderNumber, form())).toEqual({ done: 'Saved' });
    expect((await historyOf('orders', item.id)).map(({ action }) => action)).toEqual([
      `Cancelled order ${item.orderNumber}`,
      `Reopened order ${item.orderNumber}`,
      `Changed order ${item.orderNumber}`,
    ]);
  });

  it('only those in the access table may do it [A2]', async () => {
    const { orderNumber, stages } = await order();
    const target = { orderNumber, stageId: stages[0]!.id };
    for (const who of ['brandUser', 'supplierUser'] as const)
      for (const attempt of [
        () => createOrder(w[who], {}),
        () => orderChoices(w[who]),
        () => orderToEdit(w[who], orderNumber),
        () => updateOrder(w[who], orderNumber, form()),
        () => setCancelled(w[who], orderNumber, true),
        () => listWaiting(w[who]),
        () => countWaiting(w[who]),
        () => verifyUpdate(w[who], 1),
        () => returnUpdate(w[who], 1, { reason: 'x' }),
      ])
        await expect(attempt()).rejects.toThrow('may not');
    await expect(setCancelled(w.operations, orderNumber, true)).rejects.toThrow(
      'may not cancelOrders',
    );
    for (const who of ['admin', 'operations', 'brandUser'] as const)
      await expect(sendUpdate(w[who], target, {})).rejects.toThrow('may not sendUpdates');
  });
});

describe('lists [O5]', () => {
  it('shows the most urgent first and moves finished orders to their own list', async () => {
    const brand = await addBrand();
    const user = await addUser({ userType: 'brand', brandId: brand.id });
    const make = (startDate: string) =>
      addOrder(brand.id, w.supplier.factory.id, w.admin.id, { startDate });
    const fine = await make(TODAY);
    const late = await make(addDays(TODAY, -9));
    const risk = await make(addDays(TODAY, -2));
    const shipped = await make(TODAY);
    const cancelled = await make(TODAY);
    await currentDb()
      .update(orderStages)
      .set({ completedOn: TODAY })
      .where(eq(orderStages.orderId, shipped.id));
    await setCancelled(w.admin, cancelled.orderNumber, true);

    const list = await listOrders(user);
    expect(list.orders.map(({ orderNumber }) => orderNumber)).toEqual(
      [late, risk, fine].map(({ orderNumber }) => orderNumber),
    );
    expect(list).toMatchObject({ statuses: ['late', 'at risk', 'on track'], hasMore: false });
    const finished = await listFinishedOrders(user);
    expect(finished.orders.map(({ orderNumber }) => orderNumber)).toEqual(
      [cancelled, shipped].map(({ orderNumber }) => orderNumber),
    );
    expect(finished).toMatchObject({ statuses: [], hasMore: false });
  });

  it('comes in pages without losing or repeating an order', async () => {
    const brand = await addBrand();
    const user = await addUser({ userType: 'brand', brandId: brand.id });
    const first = await addOrder(brand.id, w.supplier.factory.id, w.admin.id);
    const { brandId, factoryId, productTypeId, item, quantity, startDate, createdBy } = first;
    const values = { brandId, factoryId, productTypeId, item, quantity, startDate, createdBy };
    const copies = await currentDb()
      .insert(orders)
      .values(Array.from({ length: PAGE_SIZE }, () => values))
      .returning({ id: orders.id });
    await currentDb()
      .insert(orderStages)
      .values(
        copies.map(({ id }) => ({
          orderId: id,
          name: 'Only',
          position: 1,
          plannedDate: startDate,
        })),
      );
    for (const list of [listOrders, listFinishedOrders]) {
      const [one, two] = [await list(user), await list(user, 2)];
      expect([one.orders.length, one.hasMore, two.orders.length, two.hasMore]).toEqual([
        PAGE_SIZE,
        true,
        1,
        false,
      ]);
      expect(new Set([...one.orders, ...two.orders].map(({ id }) => id)).size).toBe(PAGE_SIZE + 1);
      await currentDb()
        .update(orders)
        .set({ state: 'cancelled' })
        .where(eq(orders.brandId, brand.id));
    }
  });
});

describe('sending updates [U1, U2]', () => {
  it('waits for a check: staff and the supplier see it, the brand does not [P3]', async () => {
    const item = await order();
    expect(await send(item, { note: ' 700 of 900 cut ' })).toEqual(SENT);
    const update = await newest(item);
    expect(update).toMatchObject({
      note: '700 of 900 cut',
      state: 'pending',
      submittedBy: w.supplierUser.id,
      completesStage: false,
    });
    expect(await seen(w.brandUser, item)).toEqual([]);
    for (const user of [w.supplierUser, w.admin, w.operations])
      expect(await seen(user, item)).toMatchObject([
        { note: '700 of 900 cut', state: 'pending', stage: 'Confirmed' },
      ]);
    expect((await findOrder(w.brandUser, item.orderNumber))!.progress.done).toBe(0);
    expect(await historyOf('updates', update.id)).toMatchObject([
      { userId: w.supplierUser.id, action: `Sent an update for order ${item.orderNumber}` },
    ]);
  });

  it('is refused for the order of another supplier, which also sees none of it [P1]', async () => {
    const item = await order();
    const user = w.otherSupplierUser;
    expect(await send(item, {}, { user })).toEqual({ error: 'This order no longer exists' });
    await send(item);
    expect(await seen(user, item)).toEqual([]);
    expect(await updatesOf(item)).toHaveLength(1);
    // A stage of someone else's order cannot be slipped in either.
    const mine = await addOrder(w.brand.id, w.otherSupplier.factory.id, w.admin.id);
    expect(
      (
        await sendUpdate(
          user,
          { orderNumber: mine.orderNumber, stageId: item.stages[0]!.id },
          { note: 'x', happenedOn: TODAY },
        )
      ).error,
    ).toContain('already complete');
  });

  it.each([
    [{ note: ' ' }, 'Describe what happened'],
    [{ note: 'x'.repeat(501) }, 'Use at most 500 characters'],
    [{ happenedOn: 'yesterday' }, 'Enter the date'],
    [{ happenedOn: addDays(TODAY, 2) }, 'The date is in the future'],
    [{ happenedOn: addDays(TODAY, -366) }, 'The date is too long ago'],
  ])('refuses %j', async (values, error) => {
    const item = await order();
    expect(await send(item, values)).toEqual({ error });
    expect(await updatesOf(item)).toEqual([]);
  });

  it('accepts tomorrow, because Asia is ahead of Berlin, and a year back', async () => {
    const item = await order();
    for (const days of [1, -365])
      expect(await send(item, { happenedOn: addDays(TODAY, days) })).toEqual(SENT);
  });

  it('only for the present stage, and complete only once at a time', async () => {
    const item = await order();
    const open = { error: 'You already reported this stage as complete. Lederlink is checking it' };
    expect((await send(item, {}, { stage: 1 })).error).toContain('already complete');
    expect(await send(item, { completesStage: 'on' })).toEqual(SENT);
    expect(await send(item, { completesStage: 'on' })).toEqual(open);
    expect(await send(item), 'a note is still fine').toEqual(SENT);
    const both = await order();
    const results = await Promise.all([
      send(both, { completesStage: 'on' }),
      send(both, { completesStage: 'on' }),
    ]);
    expect(results).toContainEqual(SENT);
    expect(results).toContainEqual(open);
  });

  it('a stage cannot be finished before the one before it', async () => {
    const item = await order({ startDate: addDays(TODAY, -20) });
    await complete(item, 0, addDays(TODAY, -5));
    const early = { completesStage: 'on', happenedOn: addDays(TODAY, -6) };
    expect((await send(item, early, { stage: 1 })).error).toContain(
      'The stage before was finished on',
    );
    expect(await send(item, { ...early, completesStage: undefined }, { stage: 1 })).toEqual(SENT);
    expect(await send(item, { ...early, happenedOn: addDays(TODAY, -5) }, { stage: 1 })).toEqual(
      SENT,
    );
  });

  it('is refused for cancelled and shipped orders', async () => {
    const [cancelled, shipped] = [await order(), await order()];
    await setCancelled(w.admin, cancelled.orderNumber, true);
    expect(await send(cancelled)).toEqual({ error: 'This order is cancelled' });
    for (const stage of [0, 1, 2]) await complete(shipped, stage);
    expect((await findOrder(w.brandUser, shipped.orderNumber))!.progress.status).toBe('shipped');
    expect((await send(shipped, {}, { stage: 2 })).error).toContain('already complete');
  });
});

describe('checking updates [U3, U4]', () => {
  it('verifying shows it to the brand and moves the order forward', async () => {
    const item = await order({ startDate: addDays(TODAY, -3) });
    await send(item, { completesStage: 'on', note: 'Confirmed by us' });
    const { id } = await newest(item);
    expect(await listWaiting(w.operations)).toContainEqual(
      expect.objectContaining({
        id,
        orderNumber: item.orderNumber,
        factory: w.supplier.factory.name,
        brand: w.brand.name,
        submittedBy: w.supplierUser.name,
      }),
    );
    const before = await countWaiting(w.operations);
    expect(await verifyUpdate(w.operations, id)).toEqual(VERIFIED);
    expect(await countWaiting(w.operations)).toBe(before - 1);
    expect(await seen(w.brandUser, item)).toEqual([
      {
        // Its place in the list. The real number would show gaps for hidden updates [P3].
        id: 0,
        stage: 'Confirmed',
        note: 'Confirmed by us',
        completesStage: true,
        happenedOn: TODAY,
        state: 'verified',
        returnReason: null,
        replacesUpdateId: null,
        photos: [],
      },
    ]);
    const now = (await findOrder(w.brandUser, item.orderNumber))!;
    expect(now.stages[0]!.completedOn).toBe(TODAY);
    expect(now.progress).toMatchObject({
      done: 1,
      delay: 3,
      status: 'at risk',
      shipping: addDays(TODAY, 20),
    });
    expect(await newest(item)).toMatchObject({
      reviewedBy: w.operations.id,
      reviewedAt: expect.any(Date),
    });
    expect((await historyOf('updates', id)).at(-1)).toMatchObject({
      userId: w.operations.id,
      action: `Verified an update for order ${item.orderNumber}`,
    });
  });

  it('counts the day the work was done, not the day of the check [U4]', async () => {
    const item = await order({ startDate: addDays(TODAY, -3) });
    await complete(item, 0, addDays(TODAY, -2));
    const { stages, progress } = (await findOrder(w.admin, item.orderNumber))!;
    expect(stages[0]!.completedOn).toBe(addDays(TODAY, -2));
    expect(progress.delay).toBe(1);
  });

  it('a note without a finished stage moves nothing', async () => {
    const item = await order();
    await send(item);
    await verifyUpdate(w.admin, (await newest(item)).id);
    expect((await findOrder(w.admin, item.orderNumber))!.progress.done).toBe(0);
    expect(await seen(w.brandUser, item)).toHaveLength(1);
  });

  it('refuses a text with the factory or supplier name [P2]', async () => {
    for (const name of [w.supplier.name, w.supplier.factory.name]) {
      const item = await order();
      await send(item, { note: `Cut at ${name.toUpperCase()}!`, completesStage: 'on' });
      expect((await verifyUpdate(w.admin, (await newest(item)).id)).error).toContain(
        'name of the factory or supplier',
      );
      expect(await seen(w.brandUser, item)).toEqual([]);
      expect((await findOrder(w.admin, item.orderNumber))!.progress.done).toBe(0);
    }
  });

  it('sending back needs a reason, and the supplier can correct it once', async () => {
    const item = await order();
    await send(item, { completesStage: 'on' });
    const { id } = await newest(item);
    expect(await returnUpdate(w.admin, id, { reason: ' ' })).toEqual({ error: 'Enter a reason' });
    expect(await returnUpdate(w.admin, id, { reason: 'x'.repeat(501) })).toEqual({
      error: 'Use at most 500 characters',
    });
    expect(
      (await returnUpdate(w.admin, id, { reason: `Not good for ${w.brand.name}.` })).error,
    ).toContain('brand name');
    expect(await returnUpdate(w.admin, id, { reason: 'How many?' })).toEqual({
      done: 'Sent back to the supplier',
    });
    expect(await seen(w.supplierUser, item)).toMatchObject([
      { state: 'returned', returnReason: 'How many?' },
    ]);
    expect(await seen(w.brandUser, item)).toEqual([]);
    expect(await newest(item)).toMatchObject({
      reviewedBy: w.admin.id,
      reviewedAt: expect.any(Date),
    });
    expect((await historyOf('updates', id)).at(-1)).toMatchObject({
      userId: w.admin.id,
      after: { reason: 'How many?' },
    });

    expect(await send(item, { completesStage: 'on', note: 'All 900' }, { replaces: id })).toEqual(
      SENT,
    );
    expect(await send(item, {}, { replaces: id })).toEqual({
      error: 'This update was already corrected',
    });
    await verifyUpdate(w.admin, (await newest(item)).id);
    // The brand does not learn that there was an earlier version [P3].
    expect(await seen(w.brandUser, item)).toMatchObject([
      { note: 'All 900', replacesUpdateId: null },
    ]);
    expect(await seen(w.supplierUser, item)).toMatchObject([{ replacesUpdateId: id }, { id }]);
  });

  it('a correction stays with its own stage, even when the order has moved on', async () => {
    const item = await order();
    await send(item, { note: 'Half' });
    const { id } = await newest(item);
    await returnUpdate(w.admin, id, { reason: 'Half of what?' });
    await complete(item, 0);
    expect(
      (await send(item, { completesStage: 'on' }, { stage: 1, replaces: id })).error,
    ).toContain('already complete');
    expect(await send(item, { note: 'Half of 900' }, { stage: 1, replaces: id })).toEqual(SENT);
    expect((await seen(w.supplierUser, item))[0]).toMatchObject({
      note: 'Half of 900',
      stage: 'Confirmed',
    });
  });

  it('lists what a supplier has to correct, only for that supplier [P1]', async () => {
    const [item, cancelled] = [await order(), await order()];
    const listed = async (user: typeof w.admin) =>
      (await listToCorrect(user)).map(({ orderNumber }) => orderNumber);
    for (const each of [item, cancelled]) {
      await send(each);
      expect(await listed(w.supplierUser), 'still waiting').not.toContain(each.orderNumber);
      await returnUpdate(w.admin, (await newest(each)).id, { reason: 'Why?' });
      expect(await listed(w.supplierUser)).toContain(each.orderNumber);
    }
    expect(await listed(w.otherSupplierUser)).toEqual([]);
    for (const user of [w.brandUser, w.admin, w.operations])
      await expect(listToCorrect(user)).rejects.toThrow('may not sendUpdates');
    await setCancelled(w.admin, cancelled.orderNumber, true);
    expect(await listed(w.supplierUser)).not.toContain(cancelled.orderNumber);
    await send(item, {}, { replaces: (await newest(item)).id });
    expect(await listed(w.supplierUser)).not.toContain(item.orderNumber);
  });

  it('only a returned update of the same order can be corrected', async () => {
    const [item, other] = [await order(), await order()];
    await send(item);
    const { id } = await newest(item);
    const refused = { error: 'This update was already corrected' };
    expect(await send(item, {}, { replaces: id }), 'still waiting').toEqual(refused);
    await returnUpdate(w.admin, id, { reason: 'Why?' });
    expect(await send(other, {}, { replaces: id })).toEqual(refused);
  });

  it('is decided once, also by two people at the same moment', async () => {
    const item = await order();
    await send(item, { completesStage: 'on' });
    const { id } = await newest(item);
    const results = await Promise.all([
      verifyUpdate(w.admin, id),
      returnUpdate(w.operations, id, { reason: 'No' }),
    ]);
    expect(results.filter(({ done }) => done)).toHaveLength(1);
    const decided = { error: 'This update was already checked, or its order is cancelled' };
    expect(results).toContainEqual(decided);
    expect(await verifyUpdate(w.admin, id)).toEqual(decided);
    expect(await verifyUpdate(w.admin, 999_999)).toEqual(decided);
    expect(await returnUpdate(w.admin, id, { reason: 'No' })).toEqual(decided);
    const { state } = await newest(item);
    expect((await findOrder(w.admin, item.orderNumber))!.progress.done).toBe(
      state === 'verified' ? 1 : 0,
    );
  });

  it('a cancelled order has nothing to check', async () => {
    const item = await order();
    await send(item);
    const { id } = await newest(item);
    await setCancelled(w.admin, item.orderNumber, true);
    expect((await listWaiting(w.admin)).map((update) => update.id)).not.toContain(id);
    expect((await verifyUpdate(w.admin, id)).error).toContain('cancelled');
  });
});

describe('the database itself refuses', () => {
  const insert = async (values: Partial<typeof updates.$inferInsert>) => {
    const item = await order();
    return currentDb()
      .insert(updates)
      .values({
        orderId: item.id,
        orderStageId: item.stages[0]!.id,
        note: 'x',
        completesStage: false,
        happenedOn: TODAY,
        submittedBy: w.supplierUser.id,
        ...values,
      });
  };
  it('accepts a normal update', async () => {
    await expect(insert({})).resolves.toBeDefined();
  });
  it('an update with the stage of another order', async () => {
    await expect(insert({ orderStageId: (await order()).stages[0]!.id })).rejects.toThrow();
  });
  it.each([
    { state: 'returned' as const },
    { state: 'returned' as const, returnReason: '' },
    { state: 'verified' as const },
    { returnReason: 'x' },
    { state: 'other' as 'pending' },
  ])('a check that does not fit: %j', async (values) => {
    const reviewedBy =
      values.state === 'verified' || values.returnReason === 'x' ? undefined : w.admin.id;
    await expect(insert({ ...values, reviewedBy })).rejects.toThrow();
  });
});
