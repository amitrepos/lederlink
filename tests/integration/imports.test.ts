import { writeFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { asc, eq } from 'drizzle-orm';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import writeExcel from 'write-excel-file/node';
import { GET as downloadOriginal } from '@/app/(portal)/portal/import/[id]/original/route';
import ImportPreviewPage from '@/app/(portal)/portal/import/[id]/page';
import ImportPage from '@/app/(portal)/portal/import/page';
import {
  confirmImportAction,
  discardImportAction,
  importFileAction,
  importSheetAction,
  matchColumnsAction,
} from '@/app/actions';
import { addDays, todayInBerlin } from '@/domain/progress';
import { findOrder } from '@/server/access/orders';
import { currentDb, database } from '@/server/db/client';
import {
  auditLog,
  brands,
  importMappings,
  imports,
  orders,
  orderStages,
  productTypes,
  suppliers,
} from '@/server/db/schema';
import {
  confirmImport,
  discardImport,
  findImport,
  readOriginal,
  importFile,
  importSheet,
  listImports,
  matchColumns,
} from '@/server/imports';
import { updateOrder } from '@/server/orders';
import { readSpreadsheet, writeSpreadsheet } from '@/server/spreadsheets';
import { browser } from './browser';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addType, addUser, enter, unique } from './people';
import { fileOf, testSettings } from './sample-files';

vi.mock('next/headers', async () => (await import('./browser')).nextHeaders);
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
const google = vi.hoisted(() => ({
  pullSheet: vi.fn(),
  sheetsAddress: vi.fn<() => string | undefined>(),
}));
vi.mock('@/server/google-sheets', () => google);

let folder = '';
beforeEach(() => {
  folder = testSettings();
});
afterAll(() => database(TEST_DATABASE_URL).close());

const TODAY = todayInBerlin();
const LATER = addDays(TODAY, 30);

async function world() {
  const brand = await addBrand();
  const supplier = await addSupplier();
  return {
    brand,
    supplier,
    type: await addType(),
    admin: await addUser(),
    operations: await addUser({ userType: 'operations' }),
    brandUser: await addUser({ userType: 'brand', brandId: brand.id }),
    supplierUser: await addUser({ userType: 'supplier', supplierId: supplier.id }),
  };
}
let w: Awaited<ReturnType<typeof world>>;
beforeAll(async () => {
  testSettings();
  w = await world();
});

const HEAD = 'PO,Style,Qty,Start,Category\n';
async function startImport(lines: string, brandId = w.brand.id): Promise<number> {
  const result = await importFile(w.operations, { brandId }, fileOf(HEAD + lines, 'orders.csv'));
  if (result.error !== undefined) throw new Error(result.error);
  return result.id;
}
const settings = (values: Record<string, unknown> = {}) => ({
  item: 'Style',
  quantity: 'Qty',
  brandPoNumber: 'PO',
  startDate: 'Start',
  productType: 'Category',
  factoryId: w.supplier.factory.id,
  productTypeId: w.type.id,
  start: TODAY,
  ...values,
});
const preview = async (id: number) => (await findImport(w.admin, id))!.open!.preview!;
/** Up to the preview, with a brand of its own. */
async function ready(lines: string, brandId?: number) {
  const brand = brandId ?? (await addBrand()).id;
  const id = await startImport(lines, brand);
  expect(await matchColumns(w.operations, id, settings())).toEqual({
    done: 'The preview is below',
  });
  return { id, brand, ...(await preview(id)) };
}
const ordersOf = (brandId: number) =>
  currentDb().select().from(orders).where(eq(orders.brandId, brandId)).orderBy(asc(orders.id));
const existing = (brandId: number, values: Parameters<typeof addOrder>[3]) =>
  addOrder(brandId, w.supplier.factory.id, w.admin.id, values);
const SAVED = { done: 'The orders are saved' };

describe('starting an import [I1, I5]', () => {
  it('keeps the original file, and saves no order', async () => {
    const id = await startImport('N-1,Tote,5,,\n');
    const original = await readOriginal(w.operations, id);
    expect(original!.ending).toBe('csv');
    expect(original!.content.toString()).toBe(`${HEAD}N-1,Tote,5,,\n`);
    expect(await ordersOf(w.brand.id)).toEqual([]);
    expect((await listImports(w.admin))[0]).toMatchObject({
      brand: w.brand.name,
      createdBy: w.operations.name,
      import: { id, sourceName: 'orders.csv', source: 'csv', state: 'preview' },
    });
  });

  it('reads Excel files', async () => {
    const file = await writeExcel([
      ['Style', 'Qty', 'Start'],
      [
        { value: 'Tote', type: String },
        { value: 5, type: Number },
        { value: new Date(`${LATER}T00:00:00Z`), type: Date, format: 'dd.mm.yyyy' },
      ],
    ] as never).toBuffer();
    const brand = await addBrand();
    const result = await importFile(w.admin, { brandId: brand.id }, fileOf(file, 'Orders.XLSX'));
    const id = (result as { id: number }).id;
    const columns = { brandPoNumber: '', productType: '' };
    expect(await matchColumns(w.admin, id, settings(columns))).toHaveProperty('done');
    expect((await preview(id)).rows).toMatchObject([
      { line: 2, result: 'new', item: 'Tote', quantity: 5, startDate: LATER },
    ]);
    expect((await readOriginal(w.admin, id))!.ending).toBe('xlsx');
  }, 30_000);

  it('refuses what it cannot use, and keeps nothing', async () => {
    const start = (file: File | undefined, brandId: unknown = w.brand.id) =>
      importFile(w.admin, { brandId }, file);
    await startImport('N-1,Tote,5,,\n');
    const before = readdirSync(folder).length;
    const big = fileOf('', 'big.csv');
    vi.spyOn(big, 'size', 'get').mockReturnValue(10 * 1024 * 1024 + 1);
    const good = fileOf(`${HEAD}1,2,3,,`, 'a.csv');
    const unreadable =
      'This file could not be read. It can have at most 5,000 lines. Open it in Excel and save it again';
    expect(await start(good, '')).toEqual({ error: 'Choose a brand' });
    expect(await start(good, 999_999)).toEqual({ error: 'Choose an active brand' });
    expect(await start(undefined)).toEqual({ error: 'Choose a file' });
    expect(await start(big)).toEqual({ error: 'The file can have at most 10 MB' });
    expect(await start(fileOf('x', 'a.xls'))).toEqual({
      error: 'Use an Excel file (.xlsx) or a CSV file',
    });
    expect(await start(fileOf('not packed', 'a.xlsx'))).toEqual({ error: unreadable });
    expect(await start(fileOf(new Uint8Array([1, 0, 2]), 'a.csv'))).toEqual({ error: unreadable });
    expect((await start(fileOf('one', 'a.csv'))).error).toContain('No table was found');
    expect(readdirSync(folder).length).toBe(before);
  });

  it('writes and reads empty cells', async () => {
    const file = await writeSpreadsheet([
      ['Item', 'Qty'],
      [null, 5],
    ]);
    expect(await readSpreadsheet(file, 'excel')).toEqual([
      ['Item', 'Qty'],
      [null, 5],
    ]);
  }, 30_000);

  it('keeps a copy of a pulled Google Sheet [I2]', async () => {
    const link = 'https://docs.google.com/x';
    google.pullSheet.mockResolvedValue({
      title: 'Orders, 2027',
      rows: [['Spring; summer; 2027'], ['Style', 'Qty', 'Colour; size'], ['@home bag', '5', '-12']],
    });
    const result = await importSheet(w.admin, { brandId: w.brand.id, link: ` ${link} ` });
    expect(google.pullSheet).toHaveBeenCalledWith(link);
    const id = (result as { id: number }).id;
    expect((await findImport(w.admin, id))!.import).toMatchObject({
      source: 'google_sheet',
      sourceName: 'Orders, 2027',
    });
    google.pullSheet.mockResolvedValue({ error: 'Not shared' });
    const columns = { brandPoNumber: '', productType: '', startDate: '' };
    await matchColumns(w.admin, id, settings(columns));
    expect((await preview(id)).rows, 'does not ask Google again').toMatchObject([
      { item: '@home bag' },
    ]);
    expect((await findImport(w.admin, id))!.open!.headers).toEqual([
      'Style',
      'Qty',
      'Colour; size',
    ]);
    const original = (await readOriginal(w.admin, id))!;
    expect(original.ending).toBe('csv');
    expect(original.content.toString(), 'harmless in Excel').toContain("'@home bag,5,'-12");
    expect(await importSheet(w.admin, { brandId: w.brand.id, link })).toEqual({
      error: 'Not shared',
    });
    expect(await importSheet(w.admin, { link })).toEqual({ error: 'Choose a brand' });
  });
});

describe('matching columns [I3]', () => {
  it('is remembered for this brand only', async () => {
    const brand = await addBrand();
    const first = await startImport('N-1,Tote,5,,\n', brand.id);
    await matchColumns(w.admin, first, settings({ item: 'Category', productType: '' }));
    const next = async (brandId: number) =>
      (await findImport(w.admin, await startImport('N-1,Tote,5,,\n', brandId)))!.open!;
    expect((await next(brand.id)).columns).toEqual({
      item: 'Category',
      quantity: 'Qty',
      brandPoNumber: 'PO',
      startDate: 'Start',
    });
    const other = await startImport('N-1,Tote,5,,\n');
    await matchColumns(w.admin, other, settings());
    expect((await next(w.brand.id)).columns.item).toBe('Style');
    expect((await next(brand.id)).columns.item, 'not changed by the other brand').toBe('Category');
    expect(await next(brand.id)).toMatchObject({ settings: null, preview: null });
    const kept = await currentDb()
      .select()
      .from(importMappings)
      .where(eq(importMappings.brandId, brand.id));
    expect(kept).toHaveLength(4);
  });

  it.each([
    [{ item: '' }, 'Choose the columns for item and quantity'],
    [{ quantity: '' }, 'Choose the columns for item and quantity'],
    [{ item: 'Unknown' }, 'Choose columns of this table'],
    [{ item: 'Qty' }, 'Use each column only once'],
    [{ factoryId: '' }, 'Choose a factory'],
    [{ factoryId: 999_999 }, 'Choose an active factory'],
    [{ productTypeId: 'x' }, 'Choose a product type'],
    [{ productTypeId: 999_999 }, 'Choose a product type'],
    [{ start: '' }, 'Enter the start date'],
  ])('refuses %j', async (values, error) => {
    const id = await startImport('N-1,Tote,5,,\n');
    expect(await matchColumns(w.admin, id, settings(values))).toEqual({ error });
  });
});

describe('preview [I4]', () => {
  it('shows new orders, changes, possible duplicates and errors, and saves nothing', async () => {
    const brand = await addBrand();
    const at = (item: string, values: object = {}) =>
      existing(brand.id, { item, brandPoNumber: 'A', quantity: 5, startDate: LATER, ...values });
    const [same, changed, cancelled] = [
      await at('Same'),
      await at('Changed'),
      await at('Cancelled', { state: 'cancelled' }),
    ];
    await at('Again', { state: 'cancelled' });
    const again = await at('Again');
    const day = addDays(LATER, 1);
    const { rows } = await ready(
      [
        `B,New,1.200,${day},${w.type.name.toUpperCase()}`,
        'A, SAME ,5,,',
        `A,Changed,6,${day},`,
        'A,Cancelled,5,,',
        'A,Again,5,,',
        'C,Same,5,,',
        'B,new,7,,',
        'D,One,many,,',
        'D,Two,5,soon,',
        'D,Three,0,,',
        'D,Four,5,,Hats',
        `D,For ${w.supplier.name},5,,`,
        'D,,5,,',
      ].join('\n'),
      brand.id,
    );
    expect(rows.map(({ line }) => line)).toEqual(rows.map((_, i) => i + 2));
    const [fresh, ...others] = rows;
    expect(fresh).toEqual({
      line: 2,
      result: 'new',
      item: 'New',
      brandPoNumber: 'B',
      quantity: 1200,
      startDate: day,
      productTypeId: w.type.id,
      productType: w.type.name,
      note: undefined,
    });
    expect(
      others.map((row) => [
        row.result,
        'orderNumber' in row ? row.orderNumber : '',
        'note' in row ? row.note : '',
      ]),
    ).toEqual([
      ['same', same.orderNumber, ''],
      [
        'changed',
        changed.orderNumber,
        expect.stringMatching(/^quantity was 5, start date was \d+ \w+ \d+$/),
      ],
      ['error', '', `${cancelled.orderNumber} is the same and is cancelled`],
      ['same', again.orderNumber, ''],
      ['new', '', `Possible duplicate: ${same.orderNumber} has the same item`],
      ['error', '', 'Same item and purchase order number as row 2'],
      ['error', '', 'The quantity is not a whole number'],
      ['error', '', 'The start date cannot be read'],
      ['error', '', 'The quantity must be above zero'],
      ['error', '', 'The product type “Hats” is not in our list'],
      ['error', '', expect.stringContaining('out of the item')],
      ['error', '', 'Enter the item'],
    ]);
    expect(rows[2], 'an empty cell keeps the date of the order').toMatchObject({ startDate: day });
    expect(rows[1]).toMatchObject({ startDate: LATER });
    expect(await ordersOf(brand.id)).toHaveLength(5);
  });

  it('shows what could not be saved later', async () => {
    const [empty] = await currentDb()
      .insert(productTypes)
      .values({ name: unique('Empty') })
      .returning();
    const brand = await addBrand();
    await existing(brand.id, { item: w.supplier.name, brandPoNumber: 'A', quantity: 5 });
    const { rows } = await ready(
      `B,Bag,5,,${empty!.name}\nA,${w.supplier.name},6,,\nC,Tote,5,,\n`,
      brand.id,
    );
    expect(rows).toMatchObject([
      { result: 'error', note: `The product type “${empty!.name}” has no stages yet` },
      { result: 'error', note: expect.stringContaining('out of the item') },
      { result: 'new' },
    ]);
  });

  it('never changes a shipped order: without a number it is a repeat order', async () => {
    const brand = await addBrand();
    const shipped = async (values: object) => {
      const order = await existing(brand.id, { quantity: 5, startDate: TODAY, ...values });
      await currentDb()
        .update(orderStages)
        .set({ completedOn: TODAY })
        .where(eq(orderStages.orderId, order.id));
      return order.orderNumber;
    };
    const repeated = await shipped({ item: 'Repeat', brandPoNumber: '' });
    const numbered = await shipped({ item: 'Tote', brandPoNumber: 'A' });
    await shipped({ item: 'Belt', brandPoNumber: 'A' });
    await existing(brand.id, { item: 'Running', brandPoNumber: '', quantity: 5 });
    const old = await shipped({ item: 'Monthly', brandPoNumber: '' });
    const { rows } = await ready(
      `,Repeat,5,,\nA,Tote,6,,\nA,Belt,5,,\n,Running,6,,\n,Monthly,5,${TODAY},\n`,
      brand.id,
    );
    expect(rows).toMatchObject([
      { result: 'new', note: `Possible duplicate: ${repeated} has the same item` },
      { result: 'error', note: `${numbered} is the same and is already shipped` },
      { result: 'same' },
      { result: 'changed' },
      { result: 'same', orderNumber: old },
    ]);
  });

  it('never compares with the orders of another brand [P1]', async () => {
    const other = await addBrand();
    await existing(other.id, { item: 'Tote', brandPoNumber: 'A' });
    expect((await ready('A,Tote,5,,\n')).rows).toMatchObject([{ result: 'new', note: undefined }]);
  });
});

describe('saving [I4]', () => {
  it('corrects old orders, but takes no other date that is far away', async () => {
    const brand = await addBrand();
    const [old, near] = [addDays(TODAY, -900), addDays(TODAY, -730)];
    for (const item of ['Same', 'More', 'Moved', 'Later'])
      await existing(brand.id, { item, brandPoNumber: 'A', quantity: 5, startDate: old });
    const { id, seen, rows } = await ready(
      [
        `A,Same,5,${old},`,
        `A,More,6,${old},`,
        `A,Moved,5,${addDays(old, 1)},`,
        `A,Later,5,${near},`,
        `A,Next,5,${addDays(TODAY, 731)},`,
        `A,Past,5,${old},`,
      ].join('\n'),
      brand.id,
    );
    const far = 'The start date is more than two years away';
    expect(rows.map((row) => [row.item, row.result, 'note' in row && row.note])).toEqual([
      ['Same', 'same', false],
      ['More', 'changed', 'quantity was 5'],
      ['Moved', 'error', far],
      ['Later', 'changed', expect.stringContaining('start date was')],
      ['Next', 'error', far],
      ['Past', 'error', far],
    ]);
    expect(await confirmImport(w.operations, id, { seen, leaveOut: 'on' })).toEqual(SAVED);
    const saved = await ordersOf(brand.id);
    expect(saved.map(({ item, quantity, startDate }) => [item, quantity, startDate])).toEqual([
      ['Same', 5, old],
      ['More', 6, old],
      ['Moved', 5, old],
      ['Later', 5, near],
    ]);
  });

  it('adds and changes orders together, and can be traced [I5]', async () => {
    const brand = await addBrand();
    const old = await existing(brand.id, {
      item: 'Old',
      brandPoNumber: 'A',
      quantity: 5,
      startDate: TODAY,
    });
    const { id, seen } = await ready(`A,Old,6,,\nB,New,7,${LATER},\nB,Bad,x,,\n`, brand.id);
    const confirm = (form: object) => confirmImport(w.operations, id, { seen, ...form });
    expect((await confirm({})).error).toContain('choose to leave these rows out');
    expect(await ordersOf(brand.id)).toHaveLength(1);
    expect(await confirm({ leaveOut: 'on' })).toEqual(SAVED);

    const [changed, added] = await ordersOf(brand.id);
    expect(changed).toMatchObject({ id: old.id, quantity: 6, startDate: TODAY, importId: null });
    expect(added).toMatchObject({
      item: 'New',
      quantity: 7,
      startDate: LATER,
      importId: id,
      factoryId: w.supplier.factory.id,
      createdBy: w.operations.id,
    });
    const seenByStaff = (await findOrder(w.admin, added!.orderNumber))!;
    expect(seenByStaff.importedFrom).toBe('orders.csv');
    expect(seenByStaff.stages).toHaveLength(3);
    expect(seenByStaff.progress.done, 'progress is never imported').toBe(0);
    for (const user of [await addUser({ userType: 'brand', brandId: brand.id }), w.supplierUser])
      expect(await findOrder(user, added!.orderNumber)).not.toHaveProperty('importedFrom');

    expect((await findImport(w.admin, id))!.import).toMatchObject({
      state: 'confirmed',
      rowsNew: 1,
      rowsChanged: 1,
      rowsFailed: 1,
      confirmedBy: w.operations.id,
    });
    const history = await currentDb().select().from(auditLog).where(eq(auditLog.rowId, id));
    expect(history.find(({ tableName }) => tableName === 'imports')).toMatchObject({
      action: 'Imported orders from orders.csv',
      after: { new: 1, changed: 1, 'left out': 1 },
    });
    expect(await confirm({ leaveOut: 'on' })).toEqual({
      error: 'This import was already saved or discarded',
    });
  });

  it('saves nothing at all when a later order cannot be saved', async () => {
    const [brand, supplier] = [await addBrand(), await addSupplier()];
    const old = await existing(brand.id, { item: 'Old', brandPoNumber: 'A', quantity: 5 });
    const id = await startImport('A,Old,6,,\nB,New,7,,\n', brand.id);
    await matchColumns(w.admin, id, settings({ factoryId: supplier.factory.id }));
    const { rows, seen } = await preview(id);
    expect(rows.map(({ result }) => result)).toEqual(['changed', 'new']);
    await currentDb().update(suppliers).set({ active: false }).where(eq(suppliers.id, supplier.id));
    expect(await confirmImport(w.admin, id, { seen })).toEqual({
      error: 'Row 3: Choose an active factory. Nothing was saved',
    });
    expect(await ordersOf(brand.id)).toMatchObject([{ id: old.id, quantity: 5 }]);
    const history = await currentDb().select().from(auditLog).where(eq(auditLog.rowId, old.id));
    expect(history.map(({ action }) => action)).not.toContain(`Changed order ${old.orderNumber}`);
    expect((await findImport(w.admin, id))!.import.state).toBe('preview');
  });

  it('refuses when something changed since the preview', async () => {
    const brand = await addBrand();
    const old = await existing(brand.id, { item: 'Old', brandPoNumber: 'A', quantity: 5 });
    const { id, seen } = await ready('A,Old,6,,\n', brand.id);
    const change = { item: 'Old', brandPoNumber: 'A', quantity: 9, startDate: TODAY };
    await updateOrder(w.admin, old.orderNumber, change);
    expect((await confirmImport(w.admin, id, { seen })).error).toContain('Someone changed this');
    expect((await ordersOf(brand.id))[0]!.quantity).toBe(9);
  });

  it('adds an order once when the same file is saved twice at the same moment', async () => {
    const brand = await addBrand();
    const [one, two] = [
      await ready('A,Tote,5,,\n', brand.id),
      await ready('A,Tote,5,,\n', brand.id),
    ];
    const results = await Promise.all(
      [one, two].map(({ id, seen }) => confirmImport(w.admin, id, { seen })),
    );
    expect(results).toContainEqual(SAVED);
    expect(results).toContainEqual({ error: expect.stringContaining('Someone changed this') });
    expect(await ordersOf(brand.id)).toHaveLength(1);
  });

  it('waits for a colleague who is changing an order, and then refuses', async () => {
    const brand = await addBrand();
    const old = await existing(brand.id, { item: 'Old', brandPoNumber: 'A', quantity: 5 });
    const { id, seen } = await ready('A,Old,6,,\n', brand.id);
    let saving: ReturnType<typeof confirmImport>;
    await currentDb().transaction(async (tx) => {
      await tx.update(orders).set({ quantity: 9 }).where(eq(orders.id, old.id));
      saving = confirmImport(w.admin, id, { seen });
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect((await saving!).error).toContain('Someone changed this');
    expect((await ordersOf(brand.id))[0]!.quantity).toBe(9);
  });

  it('refuses when nothing is new, unknown, not matched yet, or discarded', async () => {
    const closed = { error: 'This import was already saved or discarded' };
    const brand = await addBrand();
    await existing(brand.id, { item: 'Tote', brandPoNumber: 'A', quantity: 5 });
    const { id, seen } = await ready('A,Tote,5,,\n', brand.id);
    expect(await confirmImport(w.admin, id, { seen })).toEqual({
      error: 'There is nothing new to save',
    });
    expect(await confirmImport(w.admin, 999_999, { seen })).toEqual(closed);
    expect(await confirmImport(w.admin, await startImport('A,B,1,,\n'), { seen })).toEqual(closed);
    expect(await discardImport(w.admin, id)).toEqual({ done: 'The import is discarded' });
    expect(await discardImport(w.admin, id)).toEqual(closed);
    expect(await matchColumns(w.admin, id, settings())).toEqual(closed);
    expect(await findImport(w.admin, 999_999)).toBeUndefined();
    expect(await readOriginal(w.admin, 999_999)).toBeUndefined();
  });

  it('gives no orders to companies that were switched off after the preview', async () => {
    const supplier = await addSupplier();
    const brand = await addBrand();
    const id = await startImport('A,Tote,5,,\n', brand.id);
    await matchColumns(w.admin, id, settings({ factoryId: supplier.factory.id }));
    const { seen } = await preview(id);
    await currentDb().update(suppliers).set({ active: false }).where(eq(suppliers.id, supplier.id));
    expect((await confirmImport(w.admin, id, { seen })).error).toContain(
      'Choose an active factory',
    );
    await currentDb().update(suppliers).set({ active: true }).where(eq(suppliers.id, supplier.id));
    await currentDb().update(brands).set({ active: false }).where(eq(brands.id, brand.id));
    expect((await confirmImport(w.admin, id, { seen })).error).toContain('Choose an active brand');
  });

  it('stops when the kept copy is damaged', async () => {
    const { id, seen } = await ready('A,Tote,5,,\n');
    const { storedCopy } = (await findImport(w.admin, id))!.import;
    await writeFile(join(folder, storedCopy), 'one');
    await expect(confirmImport(w.admin, id, { seen })).rejects.toThrow('cannot be read');
  });
});

it('only staff import [A2]', async () => {
  for (const user of [w.brandUser, w.supplierUser])
    for (const attempt of [
      () => importFile(user, {}, undefined),
      () => importSheet(user, {}),
      () => matchColumns(user, 1, {}),
      () => listImports(user),
      () => findImport(user, 1),
      () => confirmImport(user, 1, {}),
      () => discardImport(user, 1),
      () => readOriginal(user, 1),
    ])
      await expect(attempt()).rejects.toThrow('may not importOrders');
});

describe('import pages', () => {
  const html = async (page: Promise<React.ReactNode>) => renderToStaticMarkup(await page);
  const page = (id: string | number) =>
    html(ImportPreviewPage({ params: Promise.resolve({ id: String(id) }) }));
  const formOf = (values: Record<string, unknown>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries(values))
      form.append(name, value instanceof File ? value : String(value));
    return form;
  };
  const NOT_FOUND = 'NEXT_HTTP_ERROR_FALLBACK;404';

  it('lead from the file to the saved orders', async () => {
    await enter(w.operations.id);
    const brand = await addBrand();
    const start = (file: File) => importFileAction({}, formOf({ brandId: brand.id, file }));
    expect(await start(fileOf('', ''))).toEqual({ error: 'Choose a file' });
    const file = fileOf(`${HEAD}A,Tote,5,,\nA,Bad,x,,\n`, 'brand.csv');
    const leads = await start(file).then(
      () => '',
      (problem: { digest: string }) => problem.digest,
    );
    const id = Number(/import\/(\d+)/.exec(leads)![1]);

    const first = await page(id);
    expect(first).toContain('Style, e.g. Tote');
    expect(first).not.toContain('2. Check and save');
    expect(await matchColumnsAction(id, {}, formOf(settings()))).toHaveProperty('done');
    const second = await page(id);
    expect(second).toMatch(/1 new, 0 changed, 0 already there, .*1 error/s);
    expect(second).toContain('Leave out the 1 row with errors');
    expect(second).toContain('New</b>');
    expect(second.indexOf('Error</b>')).toBeLessThan(second.indexOf('New</b>'));
    expect(second).toContain(`New orders go to ${w.supplier.factory.name}`);
    expect(second).toContain('Save 1 order');
    const seen = /name="seen" value="([^"]+)"/.exec(second)![1]!;
    expect(await confirmImportAction(id, {}, formOf({ seen, leaveOut: 'on' }))).toEqual(SAVED);
    expect(await page(id)).toContain('Saved: 1 new order, 0 changed, 1 left out.');
    expect(await html(ImportPage())).toMatch(/brand\.csv.*Saved: 1 new order/s);

    const same = await startImport('A,Tote,5,,\n', brand.id);
    await matchColumns(w.operations, same, settings());
    expect(await page(same)).toContain('All these orders are already there.');
    const again = await startImport('A,Tote,6,,\n', brand.id);
    await matchColumns(w.operations, again, settings());
    const [saved] = await ordersOf(brand.id);
    const changed = await page(again);
    expect(changed).toContain(`Changed</b> ${saved!.orderNumber}`);
    expect(changed).toContain('quantity was 5');
  });

  it('show dates of Excel files, and offer no button when nothing is new', async () => {
    await enter(w.admin.id);
    const file = await writeExcel([
      ['Style', 'Qty', 'Start', null],
      ['x', 'y', { value: new Date('2027-01-15'), type: Date, format: 'dd.mm.yyyy' }, null],
    ] as never).toBuffer();
    const started = await importFile(w.admin, { brandId: w.brand.id }, fileOf(file, 'a.xlsx'));
    const { id } = started as { id: number };
    expect(await page(id)).toContain('Start, e.g. 2027-01-15');
    await matchColumns(w.admin, id, settings({ brandPoNumber: '', productType: '' }));
    const shown = await page(id);
    expect(shown).toContain('1 error');
    expect(shown).not.toContain('name="seen"');
    expect(shown).toContain('Correct the file and import it again.');
    expect(await discardImportAction(id)).toHaveProperty('done');
    expect(await page(id)).toContain('Discarded. Nothing was saved.');
    for (const unknown of ['0', 'x', '999999'])
      await expect(page(unknown)).rejects.toThrow(NOT_FOUND);
  }, 30_000);

  it('explain Google Sheets, before and after it is set up [I2]', async () => {
    await enter(w.admin.id);
    await currentDb().update(orders).set({ importId: null });
    await currentDb().delete(imports);
    expect(await html(ImportPage())).toContain('No imports yet.');
    google.sheetsAddress.mockReturnValue(undefined);
    expect(await html(ImportPage())).toContain('Not set up yet');
    google.sheetsAddress.mockReturnValue('reader@lederlink.example');
    expect(await html(ImportPage())).toContain('<b>reader@lederlink.example</b> as a viewer');
    google.pullSheet.mockResolvedValue({ error: 'Not shared' });
    expect(await importSheetAction({}, formOf({ brandId: w.brand.id, link: 'x' }))).toEqual({
      error: 'Not shared',
    });
  });

  it('give the original only to staff', async () => {
    const id = await startImport('A,Tote,5,,\n');
    const get = (text: string) =>
      downloadOriginal(new Request('http://localhost'), { params: Promise.resolve({ id: text }) });
    browser.cookies.clear();
    expect((await get(String(id))).status).toBe(404);
    for (const user of [w.brandUser, w.supplierUser]) {
      await enter(user.id);
      expect((await get(String(id))).status).toBe(404);
      await expect(ImportPage()).rejects.toThrow(NOT_FOUND);
      const preview = ImportPreviewPage({ params: Promise.resolve({ id: String(id) }) });
      await expect(preview).rejects.toThrow(NOT_FOUND);
    }
    await enter(w.operations.id);
    expect((await get('x')).status).toBe(404);
    const csv = await get(String(id));
    expect(await csv.text()).toContain('A,Tote,5');
    expect(csv.headers.get('Content-Disposition')).toBe(`attachment; filename="import-${id}.csv"`);
    const [row] = await currentDb()
      .update(imports)
      .set({ source: 'excel' })
      .where(eq(imports.id, id))
      .returning();
    expect((await get(String(row!.id))).headers.get('Content-Type')).toContain('spreadsheetml');
  });
});
