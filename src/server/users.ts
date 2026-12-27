import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import { z } from 'zod';
import type { FormState } from '@/domain/form';
import { allow, type SessionUser } from './access/allow';
import { currentDb, isDuplicate, type Transaction } from './db/client';
import { brands, sessions, suppliers, users } from './db/schema';
import { record } from './history';
import { cancelLinks, createLink } from './links';

const DUPLICATE = { error: 'Someone with this email already exists' };
const LAST_ADMIN = { error: 'This is the last active admin. Make someone else an admin first' };
const UNKNOWN = { error: 'This user no longer exists' };

const company = z.coerce.number({ error: 'Choose a company' }).int().positive('Choose a company');
const person = {
  name: z.string().trim().min(1, 'Enter a name').max(100, 'The name is too long'),
  email: z.string().trim().toLowerCase().pipe(z.email('Enter a valid email address').max(200)),
};
/** Fields that do not belong to the user type are dropped, not stored [A1]. */
const input = z.discriminatedUnion(
  'userType',
  [
    z.object({ ...person, userType: z.literal('admin') }),
    z.object({ ...person, userType: z.literal('operations') }),
    z.object({ ...person, userType: z.literal('brand'), brandId: company }),
    z.object({ ...person, userType: z.literal('supplier'), supplierId: company }),
  ],
  { error: 'Choose a user type' },
);

function read(form: unknown) {
  const { success, data, error } = input.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  return { values: { brandId: null, supplierId: null, ...data } };
}

const LISTED = {
  id: users.id,
  name: users.name,
  email: users.email,
  userType: users.userType,
  brandId: users.brandId,
  supplierId: users.supplierId,
  brand: brands.name,
  supplier: suppliers.name,
  disabledAt: users.disabledAt,
  hasPassword: isNotNull(users.passwordHash).mapWith(Boolean),
};
const listed = () =>
  currentDb()
    .select(LISTED)
    .from(users)
    .leftJoin(brands, eq(users.brandId, brands.id))
    .leftJoin(suppliers, eq(users.supplierId, suppliers.id));

export async function listUsers(admin: SessionUser) {
  allow(admin, 'manageUsers');
  return listed().orderBy(asc(users.name), asc(users.id));
}
export type ListedUser = Awaited<ReturnType<typeof listUsers>>[number];

export async function findUser(admin: SessionUser, id: number): Promise<ListedUser | undefined> {
  allow(admin, 'manageUsers');
  return (await listed().where(eq(users.id, id)))[0];
}

/** What the history keeps about a user. Never the password. */
const PUBLIC = {
  name: users.name,
  email: users.email,
  userType: users.userType,
  brandId: users.brandId,
  supplierId: users.supplierId,
};

export async function createUser(admin: SessionUser, form: unknown): Promise<FormState> {
  allow(admin, 'manageUsers');
  const { error, values } = read(form);
  if (error) return { error };
  try {
    const link = await currentDb().transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values(values!)
        .returning({ id: users.id, ...PUBLIC });
      const { id, ...after } = user!;
      await record(tx, {
        userId: admin.id,
        action: `Created user ${after.name}`,
        tableName: 'users',
        rowId: id,
        after,
      });
      return createLink(tx, { id, passwordHash: null });
    });
    return { done: `${values!.name} was added. The link is valid for 7 days.`, link };
  } catch (problem) {
    if (isDuplicate(problem)) return DUPLICATE;
    throw problem;
  }
}

/**
 * True when another admin can still log in [A3]. Locks the admins until the change is saved,
 * so two admins who remove each other at the same moment cannot both succeed.
 */
async function anotherAdmin(tx: Transaction, id: number): Promise<boolean> {
  const admins = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(eq(users.userType, 'admin'), isNull(users.disabledAt), isNotNull(users.passwordHash)),
    )
    .orderBy(asc(users.id))
    .for('no key update');
  return admins.some((admin) => admin.id !== id);
}

/**
 * A new email can mean another person, or an invitation sent to the wrong one. So the old password,
 * logins and links end, and the new address gets its own link. Admins who change their own email
 * stay logged in, but their unused links end too.
 */
export async function updateUser(
  admin: SessionUser,
  id: number,
  form: unknown,
): Promise<FormState> {
  allow(admin, 'manageUsers');
  const { error, values } = read(form);
  if (error) return { error };
  try {
    return await currentDb().transaction(async (tx) => {
      const others = await anotherAdmin(tx, id);
      const [user] = await tx
        .select({ ...PUBLIC, disabledAt: users.disabledAt })
        .from(users)
        .where(eq(users.id, id))
        .for('no key update');
      if (!user) return UNKNOWN;
      const { disabledAt, ...before } = user;
      const newPerson = values!.email !== before.email && id !== admin.id;
      const losesAdmin = values!.userType !== 'admin' || newPerson;
      if (before.userType === 'admin' && losesAdmin && !others) return LAST_ADMIN;
      const [after] = await tx
        .update(users)
        .set(newPerson ? { ...values!, passwordHash: null } : values!)
        .where(eq(users.id, id))
        .returning(PUBLIC);
      await record(tx, {
        userId: admin.id,
        action: `Changed user ${before.name}`,
        tableName: 'users',
        rowId: id,
        before,
        after,
      });
      if (values!.email !== before.email) await cancelLinks(tx, id);
      if (!newPerson) return { done: 'Saved' };
      await tx.delete(sessions).where(eq(sessions.userId, id));
      const ended = 'Saved. The old login and links no longer work.';
      if (disabledAt) return { done: ended };
      const link = await createLink(tx, { id, passwordHash: null });
      return { done: `${ended} The new link is valid for 7 days.`, link };
    });
  } catch (problem) {
    if (isDuplicate(problem)) return DUPLICATE;
    throw problem;
  }
}

/** Disabling ends all logins and cancels open links at once [L5]. */
export async function setDisabled(
  admin: SessionUser,
  id: number,
  disabled: boolean,
): Promise<FormState> {
  allow(admin, 'manageUsers');
  return currentDb().transaction(async (tx) => {
    const others = await anotherAdmin(tx, id);
    const [user] = await tx.select().from(users).where(eq(users.id, id)).for('no key update');
    if (!user) return UNKNOWN;
    if (disabled && user.userType === 'admin' && !others) return LAST_ADMIN;
    await tx
      .update(users)
      .set({ disabledAt: disabled ? new Date() : null })
      .where(eq(users.id, id));
    if (disabled) {
      await tx.delete(sessions).where(eq(sessions.userId, id));
      await cancelLinks(tx, id);
    }
    await record(tx, {
      userId: admin.id,
      action: `${disabled ? 'Disabled' : 'Enabled'} user ${user.name}`,
      tableName: 'users',
      rowId: id,
    });
    return { done: disabled ? 'The account is disabled' : 'The account works again' };
  });
}

/** An invitation for someone without a password, otherwise a reset [L3]. */
export async function newLink(admin: SessionUser, id: number): Promise<FormState> {
  allow(admin, 'manageUsers');
  return currentDb().transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.id, id)).for('no key update');
    if (!user) return UNKNOWN;
    if (user.disabledAt) return { error: 'Enable the account first' };
    const link = await createLink(tx, user);
    await record(tx, {
      userId: admin.id,
      action: `Made a new link for ${user.name}`,
      tableName: 'users',
      rowId: id,
    });
    const valid = user.passwordHash === null ? '7 days' : '24 hours';
    return { done: `The new link is valid for ${valid}. Earlier links no longer work.`, link };
  });
}

/** The first admin comes from a setting, because nobody can invite them [L7]. */
export async function inviteFirstAdmin(email: string): Promise<string | undefined> {
  return currentDb().transaction(async (tx) => {
    if (await anotherAdmin(tx, 0)) return undefined;
    await tx
      .insert(users)
      .values({ name: 'First admin', email, userType: 'admin' })
      .onConflictDoNothing();
    const [user] = await tx
      .select()
      .from(users)
      .where(and(eq(users.email, email), eq(users.userType, 'admin'), isNull(users.disabledAt)));
    if (!user) return undefined;
    await record(tx, {
      userId: null,
      action: 'Invited the first admin',
      tableName: 'users',
      rowId: user.id,
    });
    return createLink(tx, user);
  });
}
