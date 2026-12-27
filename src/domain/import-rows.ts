import { addDays } from './progress';

export type Cell = string | number | boolean | Date | null;

/** What a brand's sheet can contain. Progress is left out on purpose: it always needs a check [I4]. */
export const IMPORT_FIELDS = {
  item: {
    label: 'Item',
    required: true,
    guesses: ['item', 'style', 'article', 'product', 'model'],
  },
  quantity: {
    label: 'Quantity',
    required: true,
    guesses: ['quantity', 'qty', 'pieces', 'pcs', 'menge'],
  },
  brandPoNumber: {
    label: 'Purchase order number',
    required: false,
    guesses: ['po', 'purchase order', 'order no', 'order number'],
  },
  startDate: { label: 'Start date', required: false, guesses: ['start', 'order date'] },
  productType: { label: 'Product type', required: false, guesses: ['type', 'category', 'group'] },
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;
export const FIELD_NAMES = Object.keys(IMPORT_FIELDS) as ImportField[];

export type ImportSettings = {
  columns: Partial<Record<ImportField, string>>;
  factoryId: number;
  /** For rows without their own product type or start date. */
  productTypeId: number;
  startDate: string;
};

export const MOST_ROWS = 500;
/** With empty ones. Longer files are refused before they fill the memory, never cut off. */
export const MOST_LINES = 5000;
const MOST_COLUMNS = 40;

export type Table = { headers: string[]; rows: { line: number; cells: Cell[] }[] };

const isEmpty = (cell: Cell | undefined) =>
  cell === undefined || cell === null || (typeof cell === 'string' && cell.trim() === '');
const textOf = (cell: Cell | undefined) =>
  isEmpty(cell) ? '' : cell instanceof Date ? cell.toISOString().slice(0, 10) : String(cell).trim();

/** The headings are the first row with at least two filled cells, so a title above them is fine. */
export function readTable(lines: Cell[][]): Table | { error: string } {
  const top = lines.findIndex((cells) => cells.filter((cell) => !isEmpty(cell)).length > 1);
  if (top === -1) return { error: 'No table was found. The first row needs the column names' };
  const names = lines[top]!.slice(0, MOST_COLUMNS).map(
    // A line break in a heading would come back differently from a form.
    (cell, i) => textOf(cell).replace(/\s+/g, ' ').slice(0, 100) || `Column ${i + 1}`,
  );
  const headers = names.map((name, i) =>
    names.indexOf(name) === i ? name : `${name} (column ${i + 1})`,
  );
  const rows = lines
    .map((cells, i) => ({ line: i + 1, cells }))
    .slice(top + 1)
    .filter(({ cells }) => cells.some((cell) => !isEmpty(cell)));
  if (rows.length === 0) return { error: 'There are no rows below the column names' };
  if (rows.length > MOST_ROWS)
    return {
      error: `The table has ${rows.length} rows. Split it into parts of at most ${MOST_ROWS}`,
    };
  return { headers, rows };
}

/** The match from the last import of this brand, or else a guess from the column names [I3]. */
export function suggestColumns(
  headers: string[],
  remembered: Partial<Record<ImportField, string>>,
): Partial<Record<ImportField, string>> {
  const taken = new Set<string>();
  const isFirst = Object.keys(remembered).length === 0;
  return Object.fromEntries(
    FIELD_NAMES.flatMap((field) => {
      const known = headers.find((header) => header === remembered[field]);
      // A field that was left out last time stays out.
      const mayGuess = isFirst || remembered[field] !== undefined;
      const guess = headers.find((header) => {
        const words = ` ${header.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')} `;
        const fits = IMPORT_FIELDS[field].guesses.some((word) => words.includes(` ${word} `));
        return mayGuess && fits && !taken.has(header);
      });
      const column = known ?? guess;
      if (!column) return [];
      taken.add(column);
      return [[field, column]];
    }),
  );
}

/** "1.200" and "1,200" are both twelve hundred. Anything unclear gives undefined, never a guess. */
export function readQuantity(cell: Cell): number | undefined {
  // In a real number a point is always a decimal point: 2.125 is not two thousand.
  if (typeof cell === 'number') return /^\d{1,9}$/.test(String(cell)) ? cell : undefined;
  const text = textOf(cell).replace(/^(\d{1,3})(?:([.,' ])(\d{3}))(?:\2(\d{3}))?$/, '$1$3$4');
  return /^\d{1,9}$/.test(text) ? Number(text) : undefined;
}

/** Text dates are read day first, as in Europe. The preview shows the month as a word. */
export function readDate(cell: Cell): string | undefined {
  const text = textOf(cell);
  const [, day, month, year] = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text) ?? [];
  const date = year ? `${year}-${month!.padStart(2, '0')}-${day!.padStart(2, '0')}` : text;
  const exists = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date));
  // 30 February would silently become 2 March.
  return exists && addDays(date, 0) === date ? date : undefined;
}

export type ImportRow = {
  line: number;
  item: string;
  brandPoNumber: string;
  quantity: number | undefined;
  /** Undefined when it cannot be read. */
  startDate: string | undefined;
  /** False when the cell is empty. An order that exists then keeps its own date. */
  hasStartDate: boolean;
  /** Empty when the row does not name one. */
  productType: string;
};

export function readRows({ headers, rows }: Table, settings: ImportSettings): ImportRow[] {
  return rows.map(({ line, cells }) => {
    const cell = (field: ImportField) => {
      const column = settings.columns[field];
      return column === undefined ? null : (cells[headers.indexOf(column)] ?? null);
    };
    const start = cell('startDate');
    return {
      line,
      item: textOf(cell('item')),
      brandPoNumber: textOf(cell('brandPoNumber')),
      quantity: readQuantity(cell('quantity')),
      hasStartDate: !isEmpty(start),
      startDate: isEmpty(start) ? settings.startDate : readDate(start),
      productType: textOf(cell('productType')),
    };
  });
}

/** The same order in the sheet and in the portal, whatever the capitals and spaces. */
export const orderKey = (order: { item: string; brandPoNumber: string }) =>
  [order.brandPoNumber, order.item].map(plain).join('\n');
export const plain = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase();
