import { readdirSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET as openFile } from '@/app/(portal)/portal/files/[key]/route';
import OrderPage from '@/app/(portal)/portal/orders/[number]/page';
import { addDocumentAction, shareDocumentAction } from '@/app/actions';
import { todayInBerlin } from '@/domain/progress';
import { findFile, listDocuments } from '@/server/access/files';
import { findOrder, listUpdates } from '@/server/access/orders';
import { currentDb, database } from '@/server/db/client';
import { auditLog, files, orders } from '@/server/db/schema';
import {
  addDocument,
  MOST_PER_LOGIN,
  MOST_UPLOADS,
  readPhotos,
  sentFiles,
  shareDocument,
} from '@/server/files';
import { updateOrder } from '@/server/orders';
import { cleanPicture, withStored } from '@/server/storage';
import {
  listWaiting,
  MOST_WAITING,
  returnUpdate,
  sendUpdate,
  verifyUpdate,
} from '@/server/updates';
import { browser } from './browser';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addUser, enter } from './people';
import { fileOf, phonePhoto, testSettings } from './sample-files';

vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

let folder = '';
beforeEach(() => {
  folder = testSettings();
});
afterAll(() => database(TEST_DATABASE_URL).close());

async function world() {
  const [brand, otherBrand] = [await addBrand(), await addBrand()];
  const [supplier, otherSupplier] = [await addSupplier(), await addSupplier()];
  return {
    brand,
    otherBrand,
    supplier,
    admin: await addUser(),
    operations: await addUser({ userType: 'operations' }),
    brandUser: await addUser({ userType: 'brand', brandId: brand.id }),
    otherBrandUser: await addUser({ userType: 'brand', brandId: otherBrand.id }),
    supplierUser: await addUser({ userType: 'supplier', supplierId: supplier.id }),
    otherSupplierUser: await addUser({ userType: 'supplier', supplierId: otherSupplier.id }),
  };
}
let w: Awaited<ReturnType<typeof world>>;
let photo: Buffer;
beforeAll(async () => {
  testSettings();
  w = await world();
  photo = await phonePhoto();
});
type User = typeof w.admin;

const order = () => addOrder(w.brand.id, w.supplier.factory.id, w.admin.id);
type Order = Awaited<ReturnType<typeof order>>;
const stored = () => readdirSync(folder).length;
const filesOf = ({ id }: Order) =>
  currentDb().select().from(files).where(eq(files.orderId, id)).orderBy(files.id);
const send = (item: Order, photos: File[], replaces?: number) =>
  sendUpdate(
    w.supplierUser,
    { orderNumber: item.orderNumber, stageId: item.stages[0]!.id, replaces },
    { note: 'Cut', happenedOn: todayInBerlin() },
    photos,
  );
const canOpen = async (user: User, key: string) => (await findFile(user, key)) !== undefined;
const view = async (user: User, { orderNumber }: Order) => (await findOrder(user, orderNumber))!;
const PDF = '%PDF-1.7 made up';

describe('photos [U1, P5]', () => {
  it('lose location and camera, stand upright and get smaller', async () => {
    const before = await sharp(photo).metadata();
    expect([Boolean(before.exif), before.orientation]).toEqual([true, 6]);
    expect(photo.includes('Factory camera')).toBe(true);
    const item = await order();
    expect(await send(item, [fileOf(photo, 'FactoryChennai.jpg')])).toHaveProperty('done');
    const [saved] = await filesOf(item);
    const content = await readFile(join(folder, saved!.key));
    const after = await sharp(content).metadata();
    expect([after.exif, after.xmp, after.iptc, after.orientation]).toEqual(
      Array(4).fill(undefined),
    );
    expect(content.includes('Factory camera')).toBe(false);
    expect([after.format, after.width, after.height]).toEqual(['jpeg', 1000, 2000]);
    expect(JSON.stringify(saved)).not.toContain('FactoryChennai');
  });

  it.each(['jpeg', 'png', 'webp'] as const)('lose it also from a small %s', async (format) => {
    const picture = await sharp({
      create: { width: 60, height: 40, channels: 3, background: '#8a5a33' },
    })
      .withExif({ IFD0: { Make: 'Factory camera' }, IFD3: { GPSLatitude: '13/1 4/1 0/1' } })
      .toFormat(format)
      .toBuffer();
    expect(picture.includes('Factory camera')).toBe(true);
    const clean = (await cleanPicture(picture))!;
    expect(clean.includes('Factory camera')).toBe(false);
    expect((await sharp(clean).metadata()).exif).toBeUndefined();
  });

  it('can be three', async () => {
    const item = await order();
    expect(await send(item, Array(3).fill(fileOf(photo, 'a.jpg')))).toHaveProperty('done');
    expect(await filesOf(item)).toHaveLength(3);
  });

  it('keep small pictures as they are, and fill what is see-through with white', async () => {
    const small = await sharp({
      create: { width: 40, height: 20, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .png()
      .toBuffer();
    const clean = (await cleanPicture(small))!;
    const { data, info } = await sharp(clean).raw().toBuffer({ resolveWithObject: true });
    expect([info.width, info.height, data[0]]).toEqual([40, 20, 255]);
  });

  it('follow their update: the brand sees them only once it is verified [P1, P3]', async () => {
    const item = await order();
    await send(item, [fileOf(photo, 'a.jpg'), fileOf(photo, 'b.jpg')]);
    const [{ key, updateId }, second] = (await filesOf(item)) as [
      typeof files.$inferSelect,
      typeof files.$inferSelect,
    ];
    const waiting = (await listWaiting(w.operations)).find(({ id }) => id === updateId)!;
    expect(waiting.photos).toEqual([key, second.key]);
    for (const user of [w.admin, w.operations, w.supplierUser])
      expect(await canOpen(user, key)).toBe(true);
    const outside = [w.otherBrandUser, w.otherSupplierUser];
    for (const user of [w.brandUser, ...outside]) expect(await canOpen(user, key)).toBe(false);
    expect(await listUpdates(w.brandUser, await view(w.brandUser, item))).toEqual([]);

    await verifyUpdate(w.admin, updateId!);
    expect(await canOpen(w.brandUser, key)).toBe(true);
    expect((await listUpdates(w.brandUser, await view(w.brandUser, item)))[0]!.photos).toEqual([
      key,
      second.key,
    ]);
    for (const user of outside) expect(await canOpen(user, key)).toBe(false);
    expect(await listDocuments(w.admin, await view(w.admin, item)), 'no document').toEqual([]);
  });

  it('of an update that was sent back stay hidden, also after a correction', async () => {
    const item = await order();
    await send(item, [fileOf(photo, 'a.jpg')]);
    const [first] = await filesOf(item);
    await returnUpdate(w.admin, first!.updateId!, { reason: 'Blurred' });
    await send(item, [fileOf(photo, 'b.jpg')], first!.updateId!);
    const second = (await filesOf(item))[1]!;
    await verifyUpdate(w.admin, second.updateId!);
    expect([
      await canOpen(w.brandUser, first!.key),
      await canOpen(w.brandUser, second.key),
    ]).toEqual([false, true]);
  });

  it('are refused when they are too many, too large or not pictures, and nothing is kept', async () => {
    const item = await order();
    const before = stored();
    const big = fileOf('', 'big.jpg');
    vi.spyOn(big, 'size', 'get').mockReturnValue(10 * 1024 * 1024 + 1);
    const unreadable = { error: 'A photo could not be read. Use JPEG, PNG or WebP' };
    const good = fileOf(photo, 'a.jpg');
    expect(await send(item, Array(4).fill(good))).toEqual({ error: 'Send at most 3 photos' });
    expect(await send(item, [big])).toEqual({
      error: 'A file can have at most 10 MB. Choose a smaller one',
    });
    expect(await send(item, [good, fileOf('<svg/>', 'a.jpg')])).toEqual(unreadable);
    expect(await send(item, [fileOf(photo.subarray(0, 200), 'broken.jpg')])).toEqual(unreadable);
    expect(await filesOf(item)).toEqual([]);
    expect(stored()).toBe(before);
  });

  it('are not even read for an order of someone else', async () => {
    const item = await order();
    const photo = fileOf('', 'a.jpg');
    const read = vi.spyOn(photo, 'bytes');
    const target = { orderNumber: item.orderNumber, stageId: item.stages[0]!.id };
    const form = { note: 'Cut', happenedOn: todayInBerlin() };
    expect(await sendUpdate(w.otherSupplierUser, target, form, [photo])).toEqual({
      error: 'This order no longer exists',
    });
    expect(read).not.toHaveBeenCalled();
  });

  it('are worked on for three uploads per login and ten in all, then others must wait', async () => {
    const busy = { error: expect.stringContaining('Try again in a minute') };
    const photos = [fileOf(photo, 'a.jpg')];
    const send = (logins: number[]) => Promise.all(logins.map((id) => readPhotos(id, photos)));
    const good = { pictures: [expect.any(Buffer)] };
    // The fourth of one login waits, but another login does not.
    expect(await send([1, 1, 1, 1, 2])).toEqual([good, good, good, busy, good]);
    const many = Array.from({ length: MOST_UPLOADS + 1 }, (_, id) => id);
    expect(await send(many)).toEqual([...many.slice(1).map(() => good), busy]);
    expect(await send([1, 1, 1]), 'free again').toEqual([good, good, good]);
    expect(await readPhotos(1, [fileOf('no picture', 'a.jpg')])).toHaveProperty('error');
    expect(await send([1, 1, 1]), 'free after an error too').toEqual([good, good, good]);
    expect([MOST_PER_LOGIN, MOST_UPLOADS]).toEqual([3, 10]);
  }, 30_000);

  it('and updates cannot fill the server: 20 per order can wait', async () => {
    const item = await order();
    for (let i = 0; i < MOST_WAITING; i++) expect(await send(item, [])).toHaveProperty('done');
    expect(await send(item, [])).toEqual({
      error: expect.stringContaining('Many updates are waiting'),
    });
  });

  it('are removed again when the order is cancelled while they are worked on', async () => {
    const item = await order();
    const slow = fileOf(photo, 'a.jpg');
    vi.spyOn(slow, 'bytes').mockImplementation(async () => {
      await currentDb().update(orders).set({ state: 'cancelled' }).where(eq(orders.id, item.id));
      return new Uint8Array(photo);
    });
    const before = stored();
    expect(await send(item, [slow])).toEqual({ error: 'This order is cancelled' });
    expect(slow.bytes).toHaveBeenCalledOnce();
    expect(stored()).toBe(before);
    expect(await filesOf(item)).toEqual([]);
  });

  it('are removed again when the update is refused or cannot be saved', async () => {
    const item = await order();
    await currentDb().update(orders).set({ state: 'cancelled' }).where(eq(orders.id, item.id));
    const before = stored();
    expect(await send(item, [fileOf(photo, 'a.jpg')])).toEqual({
      error: 'This order is cancelled',
    });
    const broken = withStored([photo], async () => {
      expect(stored()).toBe(before + 1);
      throw new Error('database is gone');
    });
    await expect(broken).rejects.toThrow('database is gone');
    expect(stored()).toBe(before);
  });
});

describe('documents [R1, R3, I6]', () => {
  const add = (
    item: Order,
    values: Record<string, string> = {},
    file = fileOf(PDF, 'Factory X.pdf'),
  ) => addDocument(w.operations, item.orderNumber, { kind: 'sample_report', ...values }, [file]);

  it('are for staff only, until staff share them', async () => {
    const item = await order();
    expect(await add(item)).toEqual({ done: 'Sample report was added' });
    const [{ id, key }] = (await filesOf(item)) as [typeof files.$inferSelect];
    expect(await readFile(join(folder, key), 'utf8')).toBe(PDF);
    const seenBy = async () =>
      Promise.all(
        [
          w.admin,
          w.operations,
          w.brandUser,
          w.supplierUser,
          w.otherBrandUser,
          w.otherSupplierUser,
        ].map((user) => canOpen(user, key)),
      );
    expect(await seenBy()).toEqual([true, true, false, false, false, false]);
    expect(await shareDocument(w.operations, key, { sharedWithBrand: 'on' })).toEqual({
      done: 'Saved',
    });
    expect(await seenBy()).toEqual([true, true, true, false, false, false]);
    await shareDocument(w.admin, key, { sharedWithSupplier: 'on' });
    expect(await seenBy()).toEqual([true, true, false, true, false, false]);
    await shareDocument(w.admin, key, {});
    expect(await seenBy()).toEqual([true, true, false, false, false, false]);

    const history = await currentDb().select().from(auditLog).where(eq(auditLog.rowId, id));
    expect(history.filter(({ tableName }) => tableName === 'files')).toMatchObject([
      { action: `Added a document to order ${item.orderNumber}`, userId: w.operations.id },
      { before: { sharedWithBrand: false }, after: { sharedWithBrand: true } },
      { after: { sharedWithBrand: false, sharedWithSupplier: true } },
      { after: { sharedWithBrand: false, sharedWithSupplier: false } },
    ]);
  });

  it('show their file name only to staff, because it could name a company [P2, P4]', async () => {
    const item = await order();
    await add(item, { sharedWithBrand: 'on', sharedWithSupplier: 'on' });
    const [staff] = await listDocuments(w.admin, await view(w.admin, item));
    expect(staff).toMatchObject({ name: 'Factory X.pdf', sharedWithBrand: true });
    for (const user of [w.brandUser, w.supplierUser]) {
      const [document] = await listDocuments(user, await view(user, item));
      expect(Object.keys(document!).sort()).toEqual(['key', 'kind', 'uploadedAt']);
      expect((await findFile(user, document!.key))!.name).toBe(
        `${item.orderNumber} Sample report.pdf`,
      );
    }
  });

  it('that are images lose their hidden data too [P5]', async () => {
    const item = await order();
    await add(item, {}, fileOf(photo, 'scan.jpg'));
    const [{ key, type }] = (await filesOf(item)) as [typeof files.$inferSelect];
    expect(type).toBe('jpg');
    expect((await sharp(await readFile(join(folder, key))).metadata()).exif).toBeUndefined();
  });

  it('are refused when something is wrong', async () => {
    const item = await order();
    const before = stored();
    const big = fileOf('', 'big.pdf');
    vi.spyOn(big, 'size', 'get').mockReturnValue(10 * 1024 * 1024 + 1);
    const type = { error: 'Use a PDF, Word, Excel, email or image file' };
    expect(await add(item, { kind: 'photo' })).toEqual({ error: 'Choose what the document is' });
    expect(await add(item, {}, big)).toEqual({
      error: 'A file can have at most 10 MB. Choose a smaller one',
    });
    expect(await add(item, {}, fileOf('<html>', 'a.html'))).toEqual(type);
    expect(await add(item, {}, fileOf(photo.subarray(0, 200), 'a.jpg'))).toEqual(type);
    expect(await addDocument(w.admin, item.orderNumber, { kind: 'other' }, [])).toEqual({
      error: 'Choose a file',
    });
    expect(await add({ ...item, orderNumber: 'LL-0' })).toEqual({
      error: 'This order no longer exists',
    });
    expect(stored()).toBe(before);
  });

  it('only staff add and share them, and photos cannot be shared by hand [A2]', async () => {
    const item = await order();
    await send(item, [fileOf(photo, 'a.jpg')]);
    const [{ key }] = (await filesOf(item)) as [typeof files.$inferSelect];
    const gone = { error: 'This document no longer exists' };
    expect(await shareDocument(w.admin, key, { sharedWithBrand: 'on' })).toEqual(gone);
    expect(await shareDocument(w.admin, 'unknown', {})).toEqual(gone);
    for (const user of [w.brandUser, w.supplierUser]) {
      await expect(addDocument(user, item.orderNumber, {}, [])).rejects.toThrow('may not');
      await expect(shareDocument(user, key, {})).rejects.toThrow('may not');
    }
  });

  it('keep brand and factory fixed, so no new company opens earlier documents [P1]', async () => {
    const item = await order();
    await add(item, { sharedWithBrand: 'on' });
    const change = {
      item: 'Tote',
      quantity: 1,
      startDate: todayInBerlin(),
      brandId: w.otherBrand.id,
    };
    expect((await updateOrder(w.admin, item.orderNumber, change)).error).toContain(
      'after the first update or document',
    );
  });
});

it('a brand cannot change while its first document is being added [P1]', async () => {
  const item = await order();
  const change = {
    item: 'Tote',
    quantity: 1,
    startDate: todayInBerlin(),
    brandId: w.otherBrand.id,
  };
  const results: Promise<unknown>[] = [];
  await currentDb().transaction(async (tx) => {
    // Someone is changing the order, so both have to wait for it.
    await tx.select().from(orders).where(eq(orders.id, item.id)).for('no key update');
    results.push(
      addDocument(w.admin, item.orderNumber, { kind: 'other', sharedWithBrand: 'on' }, [
        fileOf(PDF, 'a.pdf'),
      ]),
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await filesOf(item), 'waits').toEqual([]);
    results.push(updateOrder(w.admin, item.orderNumber, change));
    await new Promise((resolve) => setTimeout(resolve, 100));
  });
  expect(await Promise.all(results)).toEqual([
    { done: 'Other document was added' },
    { error: expect.stringContaining('after the first update or document') },
  ]);
});

describe('opening a file', () => {
  const open = (key: string) =>
    openFile(new Request('http://localhost'), { params: Promise.resolve({ key }) });

  it('works only with a login, and never lets a document run in the browser', async () => {
    const item = await order();
    await addDocument(w.admin, item.orderNumber, { kind: 'other' }, [fileOf(PDF, 'a.pdf')]);
    await send(item, [fileOf(photo, 'a.jpg')]);
    const [document, picture] = await filesOf(item);
    browser.cookies.clear();
    expect((await open(document!.key)).status).toBe(404);
    await enter(w.brandUser.id);
    expect((await open(document!.key)).status).toBe(404);
    expect((await open('../../.env')).status).toBe(404);

    await enter(w.supplierUser.id);
    const shown = await open(picture!.key);
    expect(shown.headers.get('Content-Type')).toBe('image/jpeg');
    expect(shown.headers.get('Content-Disposition')).toMatch(/^inline/);
    await enter(w.admin.id);
    const saved = await open(document!.key);
    expect(await saved.text()).toBe(PDF);
    expect(saved.headers.get('Content-Disposition')).toBe(
      `attachment; filename="${item.orderNumber} Other document.pdf"`,
    );
    expect(saved.headers.get('Cache-Control')).toBe('private, no-store');
  });
});

it('the order page shows photos and documents, and staff see who can open them', async () => {
  const item = await order();
  const page = async (user: User) => {
    await enter(user.id);
    const params = Promise.resolve({ number: item.orderNumber });
    return renderToStaticMarkup(await OrderPage({ params }));
  };
  await send(item, [fileOf(photo, 'a.jpg'), fileOf(photo, 'b.jpg')]);
  const [first] = await filesOf(item);
  const supplierPage = await page(w.supplierUser);
  expect(supplierPage).toContain(`src="/portal/files/${first!.key}" `.trim());
  expect(supplierPage).toContain('alt="Photo 2 of 2, opens in a new tab"');
  expect(await page(w.brandUser)).not.toContain(first!.key);

  const form = (values: Record<string, string | File>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(values)) data.append(name, value);
    return data;
  };
  await enter(w.operations.id);
  const document = form({ kind: 'final_report', file: fileOf(PDF, 'Factory X.pdf') });
  expect(await addDocumentAction(item.orderNumber, {}, document)).toHaveProperty('done');
  const { key } = (await filesOf(item)).at(-1)!;
  for (const [values, text] of [
    [{}, 'Only staff can open it'],
    [{ sharedWithSupplier: 'on' }, 'The supplier can open it'],
    [{ sharedWithBrand: 'on' }, 'The brand can open it'],
    [{ sharedWithBrand: 'on', sharedWithSupplier: 'on' }, 'Brand and supplier can open it'],
  ] as const) {
    await enter(w.operations.id);
    expect(await shareDocumentAction(key, {}, form(values))).toEqual({ done: 'Saved' });
    expect(await page(w.admin)).toContain(`<summary>${text}. Change</summary>`);
  }
  expect(await page(w.admin)).toContain('Factory X.pdf');
  const brandPage = await page(w.brandUser);
  expect(brandPage).toContain('Final inspection report</a>');
  for (const hidden of ['Factory X.pdf', '<summary>']) expect(brandPage).not.toContain(hidden);
});

it('leaves out the empty entry of a file field that was not used', () => {
  const file = fileOf('x', 'a.pdf');
  expect(sentFiles([fileOf('', ''), 'text', file])).toEqual([file]);
});

it.each([
  { kind: 'photo' as const },
  { kind: 'other' as const, updateId: 1 },
  { kind: 'wrong' as 'other' },
])('the database refuses a file that does not fit: %j', async (values) => {
  const item = await order();
  const file = {
    orderId: item.id,
    key: 'x',
    name: 'x',
    type: 'pdf' as const,
    uploadedBy: w.admin.id,
  };
  await expect(
    currentDb()
      .insert(files)
      .values({ ...file, ...values }),
  ).rejects.toThrow();
});
