import { sql } from 'drizzle-orm';
import { loadConfig } from '@/config';
import { type Connection, database } from './db/client';

export type Health = { ok: boolean };

/** Says only "ok" or "not ok", because this address is public. */
export async function checkHealth(
  { db }: Connection = database(loadConfig().DATABASE_URL),
): Promise<Health> {
  try {
    await db.execute(sql`select 1`);
    return { ok: true };
  } catch (error) {
    console.error('Health check failed:', error);
    return { ok: false };
  }
}
