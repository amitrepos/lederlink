import { desc, eq, lt } from 'drizzle-orm';
import { allow, type SessionUser } from './access/allow';
import { currentDb, type Transaction } from './db/client';
import { auditLog, users } from './db/schema';

type Values = Record<string, unknown>;
type Entry = {
  /** Empty when the server itself did it. */
  userId: number | null;
  action: string;
  tableName: string;
  rowId: number;
  before?: Values;
  after?: Values;
};

/** Saved together with the change itself, so no change is missing here [U5]. */
export async function record(tx: Transaction, entry: Entry): Promise<void> {
  await tx.insert(auditLog).values(entry);
}

export const HISTORY_PAGE = 100;

export async function listHistory(user: SessionUser, before?: number) {
  allow(user, 'seeHistory');
  return currentDb()
    .select({
      id: auditLog.id,
      who: users.name,
      action: auditLog.action,
      before: auditLog.before,
      after: auditLog.after,
      createdAt: auditLog.createdAt,
    })
    .from(auditLog)
    .leftJoin(users, eq(auditLog.userId, users.id))
    .where(before === undefined ? undefined : lt(auditLog.id, before))
    .orderBy(desc(auditLog.id))
    .limit(HISTORY_PAGE);
}
export type HistoryEntry = Awaited<ReturnType<typeof listHistory>>[number];
