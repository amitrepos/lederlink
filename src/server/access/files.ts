import { and, asc, eq, or, type SQL } from 'drizzle-orm';
import { type DocumentKind, FILE_TYPES, labelFor } from '@/domain/files';
import { currentDb } from '../db/client';
import { factories, files, orders, updates } from '../db/schema';
import { allow, type SessionUser } from './allow';
import { type OrderView, ownOnly } from './orders';

/**
 * Staff open everything. Others need their own order, and a document that is shared with them.
 * Suppliers see their own photos, brands only those of verified updates [P1, P3, R3].
 */
function mayOpen(user: SessionUser): SQL | undefined {
  if (allow(user, 'openReports') === 'all') return undefined;
  const isPhoto = eq(files.kind, 'photo');
  return user.userType === 'brand'
    ? and(
        ownOnly(user),
        or(and(isPhoto, eq(updates.state, 'verified')), eq(files.sharedWithBrand, true)),
      )
    : and(ownOnly(user), or(isPhoto, eq(files.sharedWithSupplier, true)));
}

const readable = (user: SessionUser, only: SQL) =>
  currentDb()
    .select({ file: files, orderNumber: orders.orderNumber })
    .from(files)
    .innerJoin(orders, eq(files.orderId, orders.id))
    .innerJoin(factories, eq(orders.factoryId, factories.id))
    .leftJoin(updates, eq(files.updateId, updates.id))
    .where(and(mayOpen(user), only))
    .orderBy(asc(files.id));

export type DocumentView = {
  key: string;
  kind: DocumentKind;
  /** Only for staff: a file name could contain a company name [P2, P4]. */
  name?: string;
  sharedWithBrand?: boolean;
  sharedWithSupplier?: boolean;
  uploadedAt: Date;
};

export async function listDocuments(user: SessionUser, order: OrderView): Promise<DocumentView[]> {
  const isStaff = allow(user, 'openReports') === 'all';
  const rows = await readable(user, eq(files.orderId, order.id));
  return rows.flatMap(({ file }) => {
    const { key, kind, name, sharedWithBrand, sharedWithSupplier, uploadedAt } = file;
    if (kind === 'photo') return [];
    const forStaff = isStaff ? { name, sharedWithBrand, sharedWithSupplier } : {};
    return [{ key, kind, uploadedAt, ...forStaff }];
  });
}

/** A file someone may not open looks the same as one that does not exist [P1]. */
export async function findFile(user: SessionUser, key: string) {
  const [found] = await readable(user, eq(files.key, key));
  if (!found) return undefined;
  const { file, orderNumber } = found;
  return {
    key: file.key,
    contentType: FILE_TYPES[file.type],
    isPhoto: file.kind === 'photo',
    // Never the original name, for the same reason as above.
    name: `${orderNumber} ${labelFor(file.kind)}.${file.type}`,
  };
}
