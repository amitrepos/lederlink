import { and, asc, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { writeCsv } from '@/domain/csv';
import { MAX_FILE_MB, megabytes } from '@/domain/files';
import { type FormState, OUTDATED } from '@/domain/form';
import { shortDate, wholeNumber } from '@/domain/format';
import {
  type Cell,
  FIELD_NAMES,
  type ImportField,
  type ImportSettings,
  MOST_LINES,
  orderKey,
  plain,
  readRows,
  readTable,
  suggestColumns,
  type Table,
} from '@/domain/import-rows';
import { allow, type SessionUser } from './access/allow';
import { currentDb, type Transaction } from './db/client';
import {
  brands,
  importMappings,
  imports,
  type ImportSource,
  orders,
  orderStages,
  productTypes,
  stageTemplates,
  users,
} from './db/schema';
import { pullSheet } from './google-sheets';
import { record } from './history';
import {
  addOrder,
  anyDate,
  changeOrder,
  details,
  FAR_AWAY,
  isNear,
  nameCheck,
  problemWith,
} from './orders';
import { readSpreadsheet } from './spreadsheets';
import { readStored, withStored } from './storage';
import { stamp } from './tokens';

type Import = typeof imports.$inferSelect;
export type Started = { error: string } | { id: number; error?: undefined };

const brandInput = z.object({
  brandId: z.coerce.number({ error: 'Choose a brand' }).int().positive('Choose a brand'),
});

/** Keeps the original and opens the preview. No order is saved yet [I4, I5]. */
async function start(
  user: SessionUser,
  brandId: number,
  source: { type: ImportSource; name: string; copy: Uint8Array; cells: Cell[][] },
): Promise<Started> {
  const table = readTable(source.cells);
  if ('error' in table) return table;
  return withStored([source.copy], (keys) =>
    currentDb().transaction(async (tx): Promise<Started> => {
      const problem = await problemWith(tx, { brandId });
      if (problem) return { error: problem };
      const [added] = await tx
        .insert(imports)
        .values({
          brandId,
          source: source.type,
          sourceName: source.name,
          storedCopy: keys[0]!,
          createdBy: user.id,
        })
        .returning({ id: imports.id });
      return { id: added!.id };
    }),
  );
}

export async function importFile(
  user: SessionUser,
  form: unknown,
  file: File | undefined,
): Promise<Started> {
  allow(user, 'importOrders');
  const { success, data, error } = brandInput.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  if (!file) return { error: 'Choose a file' };
  if (file.size > megabytes(MAX_FILE_MB))
    return { error: `The file can have at most ${MAX_FILE_MB} MB` };
  const type = /\.xlsx$/i.test(file.name) ? 'excel' : /\.csv$/i.test(file.name) ? 'csv' : undefined;
  if (!type) return { error: 'Use an Excel file (.xlsx) or a CSV file' };
  const copy = await file.bytes();
  const cells = await readSpreadsheet(copy, type);
  if (!cells)
    return {
      error: `This file could not be read. It can have at most ${wholeNumber(MOST_LINES)} lines. Open it in Excel and save it again`,
    };
  return start(user, data.brandId, { type, name: file.name.slice(-200), copy, cells });
}

/** Reads the brand's sheet once and keeps a copy, so later changes there do not matter [I2, I5]. */
export async function importSheet(user: SessionUser, form: unknown): Promise<Started> {
  allow(user, 'importOrders');
  const input = brandInput.extend({ link: z.string().trim() });
  const { success, data, error } = input.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  const sheet = await pullSheet(data.link);
  if ('error' in sheet) return sheet;
  // Exactly what Google sent. It becomes a CSV file only when someone downloads it.
  const copy = Buffer.from(JSON.stringify(sheet.rows));
  return start(user, data.brandId, {
    type: 'google_sheet',
    name: sheet.title,
    copy,
    cells: sheet.rows,
  });
}

/** Reads the kept original again, so preview and saving always use the same data. */
async function tableOf({ source, storedCopy }: Import): Promise<Table> {
  const copy = await readStored(storedCopy);
  const cells =
    source === 'google_sheet'
      ? (JSON.parse(copy.toString()) as string[][])
      : await readSpreadsheet(copy, source);
  const table = readTable(cells!);
  if ('error' in table) throw new Error(`The kept copy cannot be read: ${table.error}`);
  return table;
}

const text = z.string().default('');
const settingsInput = z.object({
  ...(Object.fromEntries(FIELD_NAMES.map((field) => [field, text])) as Record<
    ImportField,
    typeof text
  >),
  factoryId: z.coerce.number({ error: 'Choose a factory' }).int().positive('Choose a factory'),
  productTypeId: z.coerce
    .number({ error: 'Choose a product type' })
    .int()
    .positive('Choose a product type'),
  start: details.startDate,
});

/** Saves which column is which, and remembers it for the brand's next import [I3]. */
export async function matchColumns(
  user: SessionUser,
  id: number,
  form: unknown,
): Promise<FormState> {
  allow(user, 'importOrders');
  const { success, data, error } = settingsInput.safeParse(form);
  if (!success) return { error: error.issues[0]!.message };
  return currentDb().transaction(async (tx) => {
    const found = await openImport(tx, id);
    if (!found) return CLOSED;
    const { headers } = await tableOf(found);
    const chosen = FIELD_NAMES.filter((field) => data[field] !== '');
    if (!data.item || !data.quantity) return { error: 'Choose the columns for item and quantity' };
    if (chosen.some((field) => !headers.includes(data[field])))
      return { error: 'Choose columns of this table' };
    if (new Set(chosen.map((field) => data[field])).size < chosen.length)
      return { error: 'Use each column only once' };
    const problem = await problemWith(tx, { factoryId: data.factoryId });
    if (problem) return { error: problem };
    const [type] = await tx
      .select()
      .from(productTypes)
      .where(eq(productTypes.id, data.productTypeId));
    if (!type) return { error: 'Choose a product type' };

    const settings: ImportSettings = {
      columns: Object.fromEntries(chosen.map((field) => [field, data[field]])),
      factoryId: data.factoryId,
      productTypeId: type.id,
      startDate: data.start,
    };
    await tx.update(imports).set({ settings }).where(eq(imports.id, id));
    await tx.delete(importMappings).where(eq(importMappings.brandId, found.brandId));
    await tx.insert(importMappings).values(
      chosen.map((ourField) => ({
        brandId: found.brandId,
        ourField,
        theirColumn: data[ourField],
      })),
    );
    return { done: 'The preview is below' };
  });
}

const CLOSED = { error: 'This import was already saved or discarded' };

/** Locked, so two people cannot save the same import. */
const openImport = async (tx: Transaction, id: number) =>
  (
    await tx
      .select()
      .from(imports)
      .where(and(eq(imports.id, id), eq(imports.state, 'preview')))
      .for('update')
  )[0];

type Values = { item: string; brandPoNumber: string; quantity: number; startDate: string };
export type PreviewRow = {
  line: number;
  item: string;
  brandPoNumber: string;
  quantity?: number;
  startDate?: string;
} & (
  | { result: 'new'; productTypeId: number; productType: string; note?: string }
  | { result: 'changed'; orderNumber: string; note: string }
  | { result: 'same'; orderNumber: string }
  | { result: 'error'; note: string }
);
const detailsInput = z.object({ ...details, startDate: anyDate });

/** Compares every row with the brand's orders. Nothing is saved here [I4]. */
async function check(tx: Transaction, found: Import, settings: ImportSettings, saving = false) {
  const rows = readRows(await tableOf(found), settings);
  const types = await tx.select().from(productTypes);
  const withStages = await tx
    .selectDistinct({ id: stageTemplates.productTypeId })
    .from(stageTemplates);
  const ofBrand = tx
    .select()
    .from(orders)
    .where(eq(orders.brandId, found.brandId))
    .orderBy(asc(orders.id));
  // While saving, nobody else can change these orders, so no newer change is overwritten.
  const existing = await (saving ? ofBrand.for('no key update') : ofBrand);
  const open = await tx
    .selectDistinct({ id: orderStages.orderId })
    .from(orderStages)
    .innerJoin(orders, eq(orderStages.orderId, orders.id))
    .where(and(eq(orders.brandId, found.brandId), isNull(orderStages.completedOn)));
  const unfinished = new Set(open.map(({ id }) => id));
  // When a cancelled and an active order are the same, the active one counts.
  existing.sort((a, b) => Number(a.state === 'active') - Number(b.state === 'active'));
  const known = new Map(existing.map((order) => [orderKey(order), order]));
  const items = new Map(existing.map((order) => [plain(order.item), order.orderNumber]));
  const hidden = await nameCheck(tx, { brandId: found.brandId, factoryId: settings.factoryId });
  const lines = new Map<string, number>();

  return rows.map(({ line, productType, hasStartDate, ...raw }): PreviewRow => {
    const values = { ...raw, line };
    const wrong = (note: string): PreviewRow => ({ ...values, result: 'error', note });
    if (raw.quantity === undefined) return wrong('The quantity is not a whole number');
    if (raw.startDate === undefined) return wrong('The start date cannot be read');
    const { data, error } = detailsInput.safeParse(raw);
    if (error) return wrong(error.issues[0]!.message);

    const key = orderKey(data);
    const earlier = lines.get(key);
    if (earlier !== undefined)
      return wrong(`Same item and purchase order number as row ${earlier}`);
    lines.set(key, line);

    const order = known.get(key);
    const isShipped = order?.state === 'active' && !unfinished.has(order.id);
    const isIdentical =
      hasStartDate && order?.quantity === data.quantity && order.startDate === data.startDate;
    // Without a purchase order number, the same item after shipping is most likely a repeat order.
    const isRepeat = isShipped && data.brandPoNumber === '' && !isIdentical;
    if (order && !isRepeat) {
      const { orderNumber } = order;
      if (order.state === 'cancelled') return wrong(`${orderNumber} is the same and is cancelled`);
      const startDate = hasStartDate ? data.startDate : order.startDate;
      const note = [
        order.quantity !== data.quantity && `quantity was ${wholeNumber(order.quantity)}`,
        order.startDate !== startDate && `start date was ${shortDate(order.startDate)}`,
      ]
        .filter(Boolean)
        .join(', ');
      if (note && isShipped) return wrong(`${orderNumber} is the same and is already shipped`);
      if (order.startDate !== startDate && !isNear(startDate)) return wrong(FAR_AWAY);
      const problem = hidden(data);
      if (note && problem) return wrong(problem);
      const now = { ...values, startDate, orderNumber };
      return note ? { ...now, result: 'changed', note } : { ...now, result: 'same' };
    }

    if (!isNear(data.startDate)) return wrong(FAR_AWAY);
    const type = productType
      ? types.find(({ name }) => plain(name) === plain(productType))
      : types.find(({ id }) => id === settings.productTypeId);
    if (!type) return wrong(`The product type “${productType}” is not in our list`);
    if (!withStages.some(({ id }) => id === type.id))
      return wrong(`The product type “${type.name}” has no stages yet`);
    const problem = hidden(data);
    if (problem) return wrong(problem);
    const similar = items.get(plain(data.item));
    return {
      ...values,
      result: 'new',
      productTypeId: type.id,
      productType: type.name,
      note: similar && `Possible duplicate: ${similar} has the same item`,
    };
  });
}

const LIST_LENGTH = 50;

/** The latest imports, for staff [I5]. */
export async function listImports(user: SessionUser) {
  allow(user, 'importOrders');
  return currentDb()
    .select({ import: imports, brand: brands.name, createdBy: users.name })
    .from(imports)
    .innerJoin(brands, eq(imports.brandId, brands.id))
    .innerJoin(users, eq(imports.createdBy, users.id))
    .orderBy(desc(imports.id))
    .limit(LIST_LENGTH);
}

/** Everything for the page of one import: the columns to match, then the preview. */
export async function findImport(user: SessionUser, id: number) {
  allow(user, 'importOrders');
  const db = currentDb();
  const [found] = await db
    .select({ import: imports, brand: brands.name })
    .from(imports)
    .innerJoin(brands, eq(imports.brandId, brands.id))
    .where(eq(imports.id, id));
  if (!found) return undefined;
  if (found.import.state !== 'preview') return { ...found, open: undefined };
  const { headers, rows } = await tableOf(found.import);
  const remembered = await db
    .select()
    .from(importMappings)
    .where(eq(importMappings.brandId, found.import.brandId));
  const { settings } = found.import;
  const preview = settings && (await db.transaction((tx) => check(tx, found.import, settings)));
  return {
    ...found,
    open: {
      headers,
      example: rows[0]!.cells,
      columns:
        settings?.columns ??
        suggestColumns(
          headers,
          Object.fromEntries(remembered.map((row) => [row.ourField, row.theirColumn])),
        ),
      settings,
      preview: preview && { rows: preview, seen: stamp(preview) },
    },
  };
}

/** Ends the transaction, so that nothing of the import is saved. */
class Stop extends Error {}

function stopIfWrong(line: number, { error }: FormState) {
  if (error) throw new Stop(`Row ${line}: ${error}. Nothing was saved`);
}

const confirmInput = z.object({
  seen: z.string(),
  leaveOut: z.literal('on').optional().transform(Boolean),
});

/** Saves all rows of the preview together, or none [I4]. */
export async function confirmImport(
  user: SessionUser,
  id: number,
  form: unknown,
): Promise<FormState> {
  allow(user, 'importOrders');
  const { seen, leaveOut } = confirmInput.parse(form);
  try {
    return await currentDb().transaction(async (tx) => {
      const found = await openImport(tx, id);
      if (!found?.settings) return CLOSED;
      const { settings, brandId } = found;
      // One import per brand at a time, so the same order cannot be added twice.
      await tx.select().from(brands).where(eq(brands.id, brandId)).for('no key update');
      const preview = await check(tx, found, settings, true);
      if (stamp(preview) !== seen) return OUTDATED;
      const failed = preview.filter(({ result }) => result === 'error').length;
      if (failed > 0 && !leaveOut)
        return { error: 'Correct the file and import it again, or choose to leave these rows out' };

      const count = { new: 0, changed: 0 };
      for (const row of preview) {
        if (row.result !== 'new' && row.result !== 'changed') continue;
        const { quantity, startDate, item, brandPoNumber } = row as Values;
        const values = { quantity, startDate, item, brandPoNumber };
        const saved =
          row.result === 'new'
            ? await addOrder(tx, user, {
                ...values,
                brandId,
                factoryId: settings.factoryId,
                productTypeId: row.productTypeId,
                importId: id,
              })
            : await changeOrder(tx, user, row.orderNumber, values);
        stopIfWrong(row.line, saved);
        count[row.result]++;
      }
      if (count.new + count.changed === 0) return { error: 'There is nothing new to save' };

      await tx
        .update(imports)
        .set({
          state: 'confirmed',
          rowsNew: count.new,
          rowsChanged: count.changed,
          rowsFailed: failed,
          confirmedBy: user.id,
          confirmedAt: new Date(),
        })
        .where(eq(imports.id, id));
      await record(tx, {
        userId: user.id,
        action: `Imported orders from ${found.sourceName}`,
        tableName: 'imports',
        rowId: id,
        after: { new: count.new, changed: count.changed, 'left out': failed },
      });
      return { done: 'The orders are saved' };
    });
  } catch (problem) {
    if (problem instanceof Stop) return { error: problem.message };
    throw problem;
  }
}

export async function discardImport(user: SessionUser, id: number): Promise<FormState> {
  allow(user, 'importOrders');
  return currentDb().transaction(async (tx) => {
    if (!(await openImport(tx, id))) return CLOSED;
    await tx.update(imports).set({ state: 'cancelled' }).where(eq(imports.id, id));
    return { done: 'The import is discarded' };
  });
}

/** The original, to trace an order to its source [I5]. A pulled sheet was kept as CSV. */
export async function readOriginal(user: SessionUser, id: number) {
  allow(user, 'importOrders');
  const [found] = await currentDb().select().from(imports).where(eq(imports.id, id));
  if (!found) return undefined;
  const copy = await readStored(found.storedCopy);
  if (found.source === 'google_sheet')
    return { content: Buffer.from(writeCsv(JSON.parse(copy.toString()))), ending: 'csv' } as const;
  return { content: copy, ending: found.source === 'excel' ? 'xlsx' : 'csv' } as const;
}
