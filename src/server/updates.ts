import { and, asc, count, eq, isNull, max } from 'drizzle-orm';
import { z } from 'zod';
import type { FormState } from '@/domain/form';
import { shortDate } from '@/domain/format';
import { addDays, mentions, todayInBerlin } from '@/domain/progress';
import { allow, type SessionUser } from './access/allow';
import { ownOnly, photoKeys } from './access/orders';
import { currentDb, type Transaction } from './db/client';
import {
  brands,
  factories,
  files,
  orders,
  orderStages,
  suppliers,
  updates,
  users,
} from './db/schema';
import { sendAlert } from './email';
import { readPhotos } from './files';
import { record } from './history';
import { withStored } from './storage';

const input = z.object({
  note: z.string().trim().min(1, 'Describe what happened').max(500, 'Use at most 500 characters'),
  completesStage: z.literal('on').optional().transform(Boolean),
  happenedOn: z.iso.date('Enter the date'),
});

/** The first stage that is not complete. */
const currentStage = async (tx: Transaction, orderId: number) =>
  (
    await tx
      .select()
      .from(orderStages)
      .where(and(eq(orderStages.orderId, orderId), isNull(orderStages.completedOn)))
      .orderBy(asc(orderStages.position))
      .limit(1)
  )[0];

/** More would only fill the server, because nobody can check them. */
export const MOST_WAITING = 20;

/** Only an order of the supplier's own company [P1]. */
const ownOrder = (db: Pick<Transaction, 'select'>, user: SessionUser, orderNumber: string) =>
  db
    .select({ id: orders.id, state: orders.state })
    .from(orders)
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .where(and(ownOnly(user), eq(orders.orderNumber, orderNumber)));
const UNKNOWN = { error: 'This order no longer exists' };

type Target = {
  orderNumber: string;
  /** The stage shown on screen, so a report never lands on another one. */
  stageId: number;
  /** When correcting an update that was sent back. */
  replaces?: number;
};

async function notNow(
  db: Pick<Transaction, 'select'>,
  order: { id: number; state: string },
): Promise<FormState | undefined> {
  if (order.state === 'cancelled') return { error: 'This order is cancelled' };
  const [waiting] = await db
    .select({ number: count() })
    .from(updates)
    .where(and(eq(updates.orderId, order.id), eq(updates.state, 'pending')));
  return waiting!.number < MOST_WAITING
    ? undefined
    : { error: 'Many updates are waiting for a check. Send the next one after that' };
}

/** A supplier reports progress. It waits for a check before the brand sees it [U1, U2]. */
export async function sendUpdate(
  user: SessionUser,
  { orderNumber, stageId, replaces }: Target,
  form: unknown,
  sent: File[] = [],
): Promise<FormState> {
  allow(user, 'sendUpdates');
  const { success, data, error } = input.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  // In Asia the next day starts earlier than in Berlin.
  const today = todayInBerlin();
  if (data.happenedOn > addDays(today, 1)) return { error: 'The date is in the future' };
  if (data.happenedOn < addDays(today, -365)) return { error: 'The date is too long ago' };

  // Before the photos, because reading them is a lot of work for the server.
  const [found] = await ownOrder(currentDb(), user, orderNumber);
  if (!found) return UNKNOWN;
  const refusal = await notNow(currentDb(), found);
  if (refusal) return refusal;
  const photos = await readPhotos(user.id, sent);
  if ('error' in photos) return photos;

  const result = await withStored<FormState>(photos.pictures, (keys) =>
    currentDb().transaction(async (tx) => {
      // Orders are never deleted, so it is still there.
      const order = (
        await ownOrder(tx, user, orderNumber).for('no key update', { of: orders })
      )[0]!;
      const changed = await notNow(tx, order);
      if (changed) return changed;

      const current = await currentStage(tx, order.id);
      let stage = current?.id === stageId ? current : undefined;
      if (replaces !== undefined) {
        const [original] = await tx
          .select({ stage: orderStages })
          .from(updates)
          .innerJoin(orderStages, eq(updates.orderStageId, orderStages.id))
          .where(
            and(
              eq(updates.id, replaces),
              eq(updates.orderId, order.id),
              eq(updates.state, 'returned'),
            ),
          );
        const [corrected] = await tx
          .select({ id: updates.id })
          .from(updates)
          .where(eq(updates.replacesUpdateId, replaces));
        if (!original || corrected) return { error: 'This update was already corrected' };
        stage = original.stage;
      }
      if (!stage || (data.completesStage && stage.id !== current?.id))
        return { error: 'This stage is already complete. Reload the page to see the present one' };
      if (data.completesStage) {
        const [earlier] = await tx
          .select({ latest: max(orderStages.completedOn) })
          .from(orderStages)
          .where(eq(orderStages.orderId, order.id));
        if (earlier!.latest && data.happenedOn < earlier!.latest)
          return {
            error: `The stage before was finished on ${shortDate(earlier!.latest)}. Check the date`,
          };
        const [open] = await tx
          .select({ id: updates.id })
          .from(updates)
          .where(
            and(
              eq(updates.orderStageId, stage.id),
              eq(updates.state, 'pending'),
              eq(updates.completesStage, true),
            ),
          );
        if (open)
          return { error: 'You already reported this stage as complete. Lederlink is checking it' };
      }

      const [update] = await tx
        .insert(updates)
        .values({
          ...data,
          orderId: order.id,
          orderStageId: stage.id,
          submittedBy: user.id,
          replacesUpdateId: replaces,
        })
        .returning({ id: updates.id });
      if (keys.length > 0)
        await tx.insert(files).values(
          keys.map((key) => ({
            orderId: order.id,
            updateId: update!.id,
            kind: 'photo' as const,
            key,
            name: 'Photo',
            type: 'jpg' as const,
            uploadedBy: user.id,
          })),
        );
      await record(tx, {
        userId: user.id,
        action: `Sent an update for order ${orderNumber}`,
        tableName: 'updates',
        rowId: update!.id,
        after: { stage: stage.name, ...data, photos: keys.length },
      });
      return { done: 'Sent. Lederlink checks it before the brand sees it.' };
    }),
  );
  if (result.done) await sendAlert('sent', orderNumber);
  return result;
}

const CHECK_AT_ONCE = 50;
const waiting = and(eq(updates.state, 'pending'), eq(orders.state, 'active'));

export async function countWaiting(user: SessionUser): Promise<number> {
  allow(user, 'verifyUpdates');
  const [result] = await currentDb()
    .select({ waiting: count() })
    .from(updates)
    .innerJoin(orders, eq(updates.orderId, orders.id))
    .where(waiting);
  return result!.waiting;
}

/** The oldest updates that wait for a check. The rest follow once these are done [U3]. */
export async function listWaiting(user: SessionUser) {
  allow(user, 'verifyUpdates');
  const rows = await currentDb()
    .select({
      id: updates.id,
      note: updates.note,
      completesStage: updates.completesStage,
      happenedOn: updates.happenedOn,
      submittedAt: updates.submittedAt,
      submittedBy: users.name,
      stage: orderStages.name,
      orderNumber: orders.orderNumber,
      item: orders.item,
      brand: brands.name,
      factory: factories.name,
    })
    .from(updates)
    .innerJoin(orderStages, eq(updates.orderStageId, orderStages.id))
    .innerJoin(orders, eq(updates.orderId, orders.id))
    .innerJoin(brands, eq(orders.brandId, brands.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .innerJoin(users, eq(updates.submittedBy, users.id))
    .where(waiting)
    .orderBy(asc(updates.id))
    .limit(CHECK_AT_ONCE);
  const photosOf = await photoKeys(rows.map(({ id }) => id));
  return rows.map((row) => ({ ...row, photos: photosOf(row.id) }));
}

/** Locks the order first, like every other change to it. */
async function lockWaiting(tx: Transaction, id: number) {
  const [found] = await tx
    .select({
      order: orders,
      update: updates,
      names: { factory: factories.name, supplier: suppliers.name },
    })
    .from(orders)
    .innerJoin(updates, eq(updates.orderId, orders.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .innerJoin(suppliers, eq(factories.supplierId, suppliers.id))
    .where(and(eq(updates.id, id), waiting))
    .for('no key update', { of: [orders, updates] });
  return found;
}

const DECIDED = { error: 'This update was already checked, or its order is cancelled' };

/** The brand can see it from now on. A finished stage moves the order forward [U3, U4]. */
export async function verifyUpdate(user: SessionUser, id: number): Promise<FormState> {
  allow(user, 'verifyUpdates');
  let orderNumber = '';
  const result = await currentDb().transaction(async (tx): Promise<FormState> => {
    const found = await lockWaiting(tx, id);
    if (!found) return DECIDED;
    const { order, update, names } = found;
    if (mentions(update.note, [names.factory, names.supplier]))
      return {
        error: 'The text contains the name of the factory or supplier. Send it back to be changed',
      };
    if (update.completesStage) {
      await tx
        .update(orderStages)
        .set({ completedOn: update.happenedOn })
        .where(eq(orderStages.id, update.orderStageId));
    }
    await tx
      .update(updates)
      .set({ state: 'verified', reviewedBy: user.id, reviewedAt: new Date() })
      .where(eq(updates.id, id));
    await record(tx, {
      userId: user.id,
      action: `Verified an update for order ${order.orderNumber}`,
      tableName: 'updates',
      rowId: id,
    });
    orderNumber = order.orderNumber;
    return { done: 'Verified. The brand can see it now.' };
  });
  if (result.done) await sendAlert('verified', orderNumber);
  return result;
}

const reasonInput = z.object({
  reason: z.string().trim().min(1, 'Enter a reason').max(500, 'Use at most 500 characters'),
});

/** The supplier sees the reason and can correct it. The brand never sees any of it [U3, P3]. */
export async function returnUpdate(
  user: SessionUser,
  id: number,
  form: unknown,
): Promise<FormState> {
  allow(user, 'verifyUpdates');
  const { success, data, error } = reasonInput.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  let orderNumber = '';
  const result = await currentDb().transaction(async (tx): Promise<FormState> => {
    const found = await lockWaiting(tx, id);
    if (!found) return DECIDED;
    // Suppliers do not see brand names, and this text goes to the supplier [P4].
    const [brand] = await tx
      .select({ name: brands.name })
      .from(brands)
      .where(eq(brands.id, found.order.brandId));
    if (mentions(data.reason, [brand!.name]))
      return { error: 'The supplier reads this text, so it cannot contain the brand name' };
    await tx
      .update(updates)
      .set({
        state: 'returned',
        reviewedBy: user.id,
        reviewedAt: new Date(),
        returnReason: data.reason,
      })
      .where(eq(updates.id, id));
    await record(tx, {
      userId: user.id,
      action: `Sent back an update for order ${found.order.orderNumber}`,
      tableName: 'updates',
      rowId: id,
      after: data,
    });
    orderNumber = found.order.orderNumber;
    return { done: 'Sent back to the supplier' };
  });
  if (result.done) await sendAlert('returned', orderNumber);
  return result;
}
