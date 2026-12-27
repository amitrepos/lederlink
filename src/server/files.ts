import { eq } from 'drizzle-orm';
import { z } from 'zod';
import {
  detectType,
  DOCUMENTS,
  type DocumentKind,
  isDocumentKind,
  MAX_FILE_MB,
  megabytes,
  MOST_PHOTOS,
} from '@/domain/files';
import type { FormState } from '@/domain/form';
import { allow, type SessionUser } from './access/allow';
import { currentDb } from './db/client';
import { files, orders } from './db/schema';
import { record } from './history';
import { cleanPicture, withStored } from './storage';

/** An empty file field arrives as a file without a name and content. */
export const sentFiles = (values: unknown[]) =>
  values.filter((value): value is File => value instanceof File && value.size > 0);
const TOO_LARGE = `A file can have at most ${MAX_FILE_MB} MB. Choose a smaller one`;

/** Whose photos are being worked on. Everything that waits stays in the memory of the server. */
const uploads: number[] = [];
export const MOST_UPLOADS = 10;
/** People in one factory often share a login, but one login must not block all others. */
export const MOST_PER_LOGIN = 3;

/** Checked and cleaned before anything is saved [P5]. */
export async function readPhotos(
  sender: number,
  photos: File[],
): Promise<{ error: string } | { pictures: Buffer[] }> {
  if (photos.length > MOST_PHOTOS) return { error: `Send at most ${MOST_PHOTOS} photos` };
  if (photos.some(({ size }) => size > megabytes(MAX_FILE_MB))) return { error: TOO_LARGE };
  if (photos.length === 0) return { pictures: [] };
  const own = uploads.filter((id) => id === sender).length;
  if (own >= MOST_PER_LOGIN || uploads.length >= MOST_UPLOADS)
    return { error: 'Other photos are still being worked on. Try again in a minute' };
  uploads.push(sender);
  try {
    return await cleanPhotos(photos);
  } finally {
    uploads.splice(uploads.indexOf(sender), 1);
  }
}

async function cleanPhotos(photos: File[]) {
  const pictures: Buffer[] = [];
  // One after the other, because a small server has little memory.
  for (const photo of photos) {
    const bytes = await photo.bytes();
    const picture = detectType(bytes, photo.name) === 'jpg' ? await cleanPicture(bytes) : undefined;
    if (!picture) return { error: 'A photo could not be read. Use JPEG, PNG or WebP' };
    pictures.push(picture);
  }
  return { pictures };
}

const box = z.literal('on').optional().transform(Boolean);
const sharing = z.object({ sharedWithBrand: box, sharedWithSupplier: box });
const documentInput = sharing.extend({
  kind: z.custom<DocumentKind>(isDocumentKind, 'Choose what the document is'),
});

/** Staff attach a document. Nobody else sees it until they share it [R1, R3]. */
export async function addDocument(
  user: SessionUser,
  orderNumber: string,
  form: unknown,
  sent: File[],
): Promise<FormState> {
  allow(user, 'uploadReports');
  const { success, data, error } = documentInput.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  const [file] = sent;
  if (!file) return { error: 'Choose a file' };
  if (file.size > megabytes(MAX_FILE_MB)) return { error: TOO_LARGE };
  const bytes = await file.bytes();
  const type = detectType(bytes, file.name);
  const content = type === 'jpg' ? await cleanPicture(bytes) : bytes;
  if (!type || !content) return { error: 'Use a PDF, Word, Excel, email or image file' };

  return withStored([content], (keys) =>
    currentDb().transaction(async (tx) => {
      const [order] = await tx
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.orderNumber, orderNumber))
        // Locked, so the brand cannot change while its first document is added [P1].
        .for('no key update');
      if (!order) return { error: 'This order no longer exists' };
      const name = file.name.slice(-200);
      const [added] = await tx
        .insert(files)
        .values({ ...data, orderId: order.id, key: keys[0]!, name, type, uploadedBy: user.id })
        .returning({ id: files.id });
      await record(tx, {
        userId: user.id,
        action: `Added a document to order ${orderNumber}`,
        tableName: 'files',
        rowId: added!.id,
        after: { ...data, kind: DOCUMENTS[data.kind], name },
      });
      return { done: `${DOCUMENTS[data.kind]} was added` };
    }),
  );
}

/** Staff choose who sees a document: staff only, brand, supplier or both [R3]. */
export async function shareDocument(
  user: SessionUser,
  key: string,
  form: unknown,
): Promise<FormState> {
  allow(user, 'uploadReports');
  const after = sharing.parse(form);
  return currentDb().transaction(async (tx) => {
    const [found] = await tx
      .select({ file: files, orderNumber: orders.orderNumber })
      .from(files)
      .innerJoin(orders, eq(files.orderId, orders.id))
      .where(eq(files.key, key))
      .for('no key update', { of: files });
    // Photos follow their update: the brand sees them once it is verified.
    if (!found || found.file.kind === 'photo') return { error: 'This document no longer exists' };
    const { id, sharedWithBrand, sharedWithSupplier } = found.file;
    await tx.update(files).set(after).where(eq(files.id, id));
    await record(tx, {
      userId: user.id,
      action: `Changed who sees a document of order ${found.orderNumber}`,
      tableName: 'files',
      rowId: id,
      before: { sharedWithBrand, sharedWithSupplier },
      after,
    });
    return { done: 'Saved' };
  });
}
