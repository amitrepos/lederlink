import { and, eq, gt, lt, or, sql } from 'drizzle-orm';
import { checkPassword } from './passwords';
import { currentDb } from './db/client';
import { brands, loginAttempts, suppliers, users } from './db/schema';
import { accountWorks } from './session';
import { fingerprint, inHours } from './tokens';

/** Failed logins allowed within 15 minutes [L4]. */
export const LIMITS = { accountFromAddress: 5, address: 30, account: 50 };
const WINDOW_HOURS = 0.25;
const KEEP_HOURS = 24;

/** The scrambled password goes along so that the login can check it has not changed since. */
export type LoginResult = { userId: number; passwordHash: string } | 'wrong' | 'blocked';

export async function checkLogin(
  email: string,
  password: string,
  address: string,
): Promise<LoginResult> {
  const db = currentDb();
  const emailHash = fingerprint(email);
  const addressHash = fingerprint(address);
  const sameEmail = eq(loginAttempts.emailHash, emailHash);
  const sameAddress = eq(loginAttempts.addressHash, addressHash);

  await db.delete(loginAttempts).where(lt(loginAttempts.attemptedAt, inHours(-KEEP_HOURS)));
  // Counted as failed before the check, so many attempts at the same moment cannot slip through.
  const [attempt] = await db
    .insert(loginAttempts)
    .values({ emailHash, addressHash })
    .returning({ id: loginAttempts.id });
  const thisAttempt = eq(loginAttempts.id, attempt!.id);

  const [failed] = await db
    .select({
      accountFromAddress: sql<number>`(count(*) filter (where ${and(sameEmail, sameAddress)}))::int`,
      address: sql<number>`(count(*) filter (where ${sameAddress}))::int`,
      account: sql<number>`(count(*) filter (where ${sameEmail}))::int`,
    })
    .from(loginAttempts)
    .where(
      and(
        eq(loginAttempts.successful, false),
        gt(loginAttempts.attemptedAt, inHours(-WINDOW_HOURS)),
        or(sameEmail, sameAddress),
      ),
    );
  if (
    failed!.accountFromAddress > LIMITS.accountFromAddress ||
    failed!.address > LIMITS.address ||
    failed!.account > LIMITS.account
  ) {
    // Not counted, so the block ends 15 minutes after the last real attempt.
    await db.delete(loginAttempts).where(thisAttempt);
    return 'blocked';
  }

  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash })
    .from(users)
    .leftJoin(brands, eq(users.brandId, brands.id))
    .leftJoin(suppliers, eq(users.supplierId, suppliers.id))
    .where(and(eq(users.email, email), accountWorks));
  if (!(await checkPassword(password, user?.passwordHash ?? null))) return 'wrong';

  await db.update(loginAttempts).set({ successful: true }).where(thisAttempt);
  await db
    .delete(loginAttempts)
    .where(and(sameEmail, sameAddress, eq(loginAttempts.successful, false)));
  return { userId: user!.id, passwordHash: user!.passwordHash! };
}
