import { describe, expect, it } from 'vitest';
import {
  type Cell,
  type ImportSettings,
  orderKey,
  readDate,
  readQuantity,
  readRows,
  readTable,
  suggestColumns,
  type Table,
} from '@/domain/import-rows';

const table = (lines: Cell[][]) => readTable(lines) as Table;

describe('finding the table [I1]', () => {
  it('skips a title and empty rows, and keeps the row numbers of the sheet', () => {
    expect(
      table([
        ['Autumn order'],
        [null, ' '],
        ['Item', 'Qty'],
        [],
        ['Bag', 5],
        ['', null],
        ['Belt', 6],
      ]),
    ).toEqual({
      headers: ['Item', 'Qty'],
      rows: [
        { line: 5, cells: ['Bag', 5] },
        { line: 7, cells: ['Belt', 6] },
      ],
    });
  });
  it('gives every column its own name', () => {
    const { headers } = table([['Qty', 'Qty', null, new Date('2027-01-02')], [1]]);
    expect(headers).toEqual(['Qty', 'Qty (column 2)', 'Column 3', '2027-01-02']);
    expect(table([['Qty\n (pcs)', 'b'], [1]]).headers[0], 'as a form sends it').toBe('Qty (pcs)');
    expect(table([['x'.repeat(200), 'b'], [1]]).headers[0]).toHaveLength(100);
    expect(table([Array(60).fill('a'), [1]]).headers).toHaveLength(40);
  });
  it.each([
    [[], 'No table was found'],
    [[['only'], ['one'], ['column']], 'No table was found'],
    [[['Item', 'Qty'], [null]], 'There are no rows'],
    [[['Item', 'Qty'], ...Array(501).fill(['a', 1])], 'The table has 501 rows'],
  ])('explains what is wrong: %#', (lines, error) => {
    expect(readTable(lines as Cell[][])).toEqual({ error: expect.stringContaining(error) });
  });
  it('accepts 500 rows', () => {
    expect(table([['Item', 'Qty'], ...Array<Cell[]>(500).fill(['a', 1])]).rows).toHaveLength(500);
  });
});

describe('matching columns [I3]', () => {
  it('guesses from usual names, and uses each column once', () => {
    expect(suggestColumns(['PO No.', 'Style', 'Order Qty', 'Start', 'Category'], {})).toEqual({
      brandPoNumber: 'PO No.',
      item: 'Style',
      quantity: 'Order Qty',
      startDate: 'Start',
      productType: 'Category',
    });
    expect(suggestColumns(['Item type'], {})).toEqual({ item: 'Item type' });
    expect(suggestColumns(['Apportion', 'Prototype'], {})).toEqual({});
  });
  it('does not guess a field that was left out last time', () => {
    const headers = ['Item', 'Qty', 'Order type'];
    const remembered = { item: 'Item', quantity: 'Qty' };
    expect(suggestColumns(headers, remembered)).toEqual(remembered);
    expect(suggestColumns(headers, {})).toEqual({ ...remembered, productType: 'Order type' });
  });
  it('prefers what was chosen last time, if it is still there', () => {
    const remembered = { item: 'Ref', quantity: 'Gone' };
    expect(suggestColumns(['Style', 'Ref', 'Pcs'], remembered)).toEqual({
      item: 'Ref',
      quantity: 'Pcs',
    });
  });
});

it.each([
  [900, 900],
  ['900', 900],
  [' 1.200 ', 1200],
  ['1,200', 1200],
  ["1'200", 1200],
  ['1 200', 1200],
  ['1.200.000', 1_200_000],
  ['1.200,000', undefined],
  ['1.20', undefined],
  [1.5, undefined],
  [2.125, undefined],
  [-5, undefined],
  [1_000_000_000, undefined],
  ['-5', undefined],
  ['900 pcs', undefined],
  ['', undefined],
  [null, undefined],
  [true, undefined],
])('reads the quantity %j as %j', (cell, quantity) => {
  expect(readQuantity(cell)).toBe(quantity);
});

it.each([
  [new Date('2027-01-15T00:00:00Z'), '2027-01-15'],
  ['2027-01-15', '2027-01-15'],
  ['15.01.2027', '2027-01-15'],
  ['5/1/2027', '2027-01-05'],
  ['5-1-2027', '2027-01-05'],
  ['30.02.2027', undefined],
  ['01/15/2027', undefined],
  ['15.01.27', undefined],
  ['soon', undefined],
  [46_000, undefined],
])('reads the date %j as %j, day first', (cell, date) => {
  expect(readDate(cell)).toBe(date);
});

it('reads rows with the chosen columns and what applies to all', () => {
  const settings: ImportSettings = {
    columns: { item: 'Style', quantity: 'Qty', startDate: 'Start' },
    factoryId: 1,
    productTypeId: 2,
    startDate: '2027-03-01',
  };
  const sheet = table([
    ['Style', 'Qty', 'Start', 'Type'],
    [' Tote ', '5', '02.01.2027', 'Bags'],
    ['Belt', 'x', null],
    [12, 1, 'later'],
  ]);
  const same = { brandPoNumber: '', productType: '' };
  expect(readRows(sheet, settings)).toEqual([
    { line: 2, item: 'Tote', quantity: 5, startDate: '2027-01-02', hasStartDate: true, ...same },
    {
      line: 3,
      item: 'Belt',
      quantity: undefined,
      startDate: '2027-03-01',
      hasStartDate: false,
      ...same,
    },
    { line: 4, item: '12', quantity: 1, startDate: undefined, hasStartDate: true, ...same },
  ]);
  const withType = { ...settings, columns: { ...settings.columns, productType: 'Type' } };
  expect(readRows(sheet, withType)[0]!.productType).toBe('Bags');
});

it('sees the same order despite capitals and spaces', () => {
  const key = orderKey({ item: 'City  Tote ', brandPoNumber: 'n-1' });
  expect(key).toBe(orderKey({ item: 'city tote', brandPoNumber: ' N-1' }));
  expect(key).not.toBe(orderKey({ item: 'city tote', brandPoNumber: 'N-2' }));
});
