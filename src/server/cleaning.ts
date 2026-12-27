import { lt } from 'drizzle-orm';
import { currentDb } from './db/client';
import { loginAttempts } from './db/schema';
import { inHours } from './tokens';

const KEEP_HOURS = 24;
const HOUR = 3_600_000;

/** Login attempts are deleted after a day, also when nobody logs in for weeks [L4]. */
export async function cleanUp(): Promise<void> {
  try {
    await currentDb()
      .delete(loginAttempts)
      .where(lt(loginAttempts.attemptedAt, inHours(-KEEP_HOURS)));
  } catch (error) {
    console.error('Old login attempts were not deleted:', (error as Error).message);
  }
}

/** At start and then every hour. */
export async function startCleaning(): Promise<void> {
  setInterval(cleanUp, HOUR).unref();
  await cleanUp();
}
