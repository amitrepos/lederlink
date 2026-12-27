import { and, eq, gt, isNull } from 'drizzle-orm';
import { loadConfig } from '@/config';
import { currentDb, type Transaction } from './db/client';
import { oneTimeLinks, sessions, users } from './db/schema';
import { record } from './history';
import { hashPassword } from './passwords';
import { fingerprint, inHours, newToken } from './tokens';

const VALID_HOURS = { invitation: 7 * 24, reset: 24 };

type Person = { id: number; passwordHash: string | null };

export async function cancelLinks(tx: Transaction, userId: number): Promise<void> {
  await tx
    .delete(oneTimeLinks)
    .where(and(eq(oneTimeLinks.userId, userId), isNull(oneTimeLinks.usedAt)));
}

/** A new link cancels the earlier one. We keep only its fingerprint, so it is shown once [L3]. */
export async function createLink(tx: Transaction, person: Person): Promise<string> {
  const purpose = person.passwordHash === null ? 'invitation' : 'reset';
  const token = newToken();
  await cancelLinks(tx, person.id);
  await tx.insert(oneTimeLinks).values({
    tokenHash: fingerprint(token),
    userId: person.id,
    purpose,
    expiresAt: inHours(VALID_HOURS[purpose]),
  });
  return new URL(`/connect/password/${token}`, loadConfig().SITE_URL).href;
}

const usable = (token: string) =>
  and(
    eq(oneTimeLinks.tokenHash, fingerprint(token)),
    isNull(oneTimeLinks.usedAt),
    gt(oneTimeLinks.expiresAt, new Date()),
  );

/** Whose link this is, or nothing when it is used, expired or made up. */
export async function readLink(token: string) {
  const [link] = await currentDb()
    .select({ name: users.name, email: users.email, purpose: oneTimeLinks.purpose })
    .from(oneTimeLinks)
    .innerJoin(users, eq(oneTimeLinks.userId, users.id))
    .where(and(usable(token), isNull(users.disabledAt)));
  return link;
}

/** Uses up the link and ends all earlier logins [L3, L6]. False when the link no longer works. */
export async function choosePassword(token: string, password: string): Promise<boolean> {
  if (!(await readLink(token))) return false;
  const passwordHash = await hashPassword(password);
  return currentDb().transaction(async (tx) => {
    // The user is locked before the link, in the same order as everywhere else.
    await tx
      .select({ id: users.id })
      .from(users)
      .innerJoin(oneTimeLinks, eq(oneTimeLinks.userId, users.id))
      .where(usable(token))
      .for('no key update', { of: users });
    // Marked as used before anything is saved: of two people opening it at the same moment, only one succeeds.
    const [link] = await tx
      .update(oneTimeLinks)
      .set({ usedAt: new Date() })
      .where(usable(token))
      .returning({ userId: oneTimeLinks.userId });
    if (!link) return false;
    await tx.update(users).set({ passwordHash }).where(eq(users.id, link.userId));
    await tx.delete(sessions).where(eq(sessions.userId, link.userId));
    await record(tx, {
      userId: link.userId,
      action: 'Chose a new password',
      tableName: 'users',
      rowId: link.userId,
    });
    return true;
  });
}
