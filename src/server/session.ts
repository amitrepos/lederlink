import { and, eq, gt, isNull, lt, or } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { loadConfig } from '@/config';
import { type Action, may } from '@/domain/access';
import type { SessionUser } from './access/allow';
import { currentDb } from './db/client';
import { brands, sessions, suppliers, users } from './db/schema';
import { fingerprint, inHours, newToken } from './tokens';

const HOURS = 7 * 24;

function cookie() {
  const secure = loadConfig().SITE_URL.startsWith('https:');
  // Browsers accept a "__Host-" cookie only from this exact site over a safe connection.
  return { name: secure ? '__Host-lederlink' : 'lederlink', secure };
}

/** The account is not disabled, and its company is not switched off [L5, A4]. */
export const accountWorks = and(
  isNull(users.disabledAt),
  or(isNull(users.brandId), eq(brands.active, true)),
  or(isNull(users.supplierId), eq(suppliers.active, true)),
);

/**
 * False when the password was changed or the account disabled since it was checked. The lock makes
 * such a change wait, and it then ends this session too [L5, L6].
 */
export async function startSession(checked: {
  userId: number;
  passwordHash: string;
}): Promise<boolean> {
  const token = newToken();
  const expires = inHours(HOURS);
  const db = currentDb();
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  const started = await db.transaction(async (tx) => {
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.id, checked.userId),
          eq(users.passwordHash, checked.passwordHash),
          isNull(users.disabledAt),
        ),
      )
      .for('no key update');
    if (!user) return false;
    await tx
      .insert(sessions)
      .values({ idHash: fingerprint(token), userId: user.id, expiresAt: expires });
    return true;
  });
  if (!started) return false;
  const { name, secure } = cookie();
  (await cookies()).set(name, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure,
    expires,
  });
  return true;
}

/** Read from the database on every request, so a change of access works at once [L5]. */
export async function currentUser(): Promise<SessionUser | undefined> {
  const token = (await cookies()).get(cookie().name)?.value;
  if (!token) return undefined;
  const [user] = await currentDb()
    .select({
      id: users.id,
      name: users.name,
      userType: users.userType,
      brandId: users.brandId,
      supplierId: users.supplierId,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .leftJoin(brands, eq(users.brandId, brands.id))
    .leftJoin(suppliers, eq(users.supplierId, suppliers.id))
    .where(
      and(
        eq(sessions.idHash, fingerprint(token)),
        gt(sessions.expiresAt, new Date()),
        accountWorks,
      ),
    );
  return user;
}

/** For every portal page and action. Without a login, it leads to the login page. */
export async function requireUser(): Promise<SessionUser> {
  return (await currentUser()) ?? redirect('/connect');
}

/** For pages of one kind of user. For others the page does not exist [A2]. */
export async function requireUserWho(action: Action): Promise<SessionUser> {
  const user = await requireUser();
  return may(user.userType, action) ? user : notFound();
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const { name, secure } = cookie();
  const token = store.get(name)?.value;
  if (token)
    await currentDb()
      .delete(sessions)
      .where(eq(sessions.idHash, fingerprint(token)));
  store.set(name, '', { httpOnly: true, sameSite: 'lax', path: '/', secure, maxAge: 0 });
}
