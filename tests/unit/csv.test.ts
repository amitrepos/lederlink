import { describe, expect, it } from 'vitest';
import { readCsv, writeCsv } from '@/domain/csv';

const read = (text: string) => readCsv(Buffer.from(text));

describe('reading CSV [I1]', () => {
  it.each([',', ';', '\t'])('finds out the separator %j', (sign) => {
    expect(read(`Item${sign}Qty\r\nBag${sign}5`)).toEqual([
      ['Item', 'Qty'],
      ['Bag', '5'],
    ]);
  });
  it('reads quotes, also with separators, line breaks and quotes inside', () => {
    expect(read('a,b\n"x, ""big""\nred",2\n5" heel,""')).toEqual([
      ['a', 'b'],
      ['x, "big"\nred', '2'],
      ['5" heel', ''],
    ]);
  });
  it('is not misled by a title, or by signs inside a quoted heading', () => {
    expect(read('Autumn 2027\n"Item, name";Qty\n"Tote, red";5')).toEqual([
      ['Autumn 2027'],
      ['Item, name', 'Qty'],
      ['Tote, red', '5'],
    ]);
  });
  it('refuses too many lines before they fill the memory', () => {
    expect(read('\n'.repeat(5000))).toHaveLength(5001);
    expect(read('\n'.repeat(10_000_000))).toBeUndefined();
    expect(read(','.repeat(1000))![0]).toHaveLength(100);
  });
  it('reads a single column, and nothing at all', () => {
    expect(read('Item')).toEqual([['Item']]);
    expect(read('')).toEqual([['']]);
  });
  it('reads UTF-8 with its mark, and files of older Excel versions', () => {
    expect(read('\ufeffGröße,1')).toEqual([['Größe', '1']]);
    expect(readCsv(Buffer.from('Größe;1', 'latin1'))).toEqual([['Größe', '1']]);
  });
});

describe('writing CSV [E1]', () => {
  it('makes text harmless that Excel would run', () => {
    const risky = ['=1+1', '+1', '-1', '@x', '\tx', '\rx'];
    const [line] = readCsv(Buffer.from(writeCsv([risky])))!;
    // Line ends inside a text are kept only as part of the quotes.
    expect(line!.slice(0, 5)).toEqual(["'=1+1", "'+1", "'-1", "'@x", "'\tx"]);
    expect(line![5]).toMatch(/^'/);
  });
  it('also inside a text, where Excel may start a new cell', () => {
    const text = writeCsv([['Bag;=1+1', 'Bag; @x', 'a\t+1', 'red-brown; size 5']]);
    expect(text).toBe("\ufeffBag;'=1+1,Bag; '@x,a\t'+1,red-brown; size 5\r\n");
  });
  it('also behind quotes, and without delay in a long cell', () => {
    expect(writeCsv([['Bag;"=1+1;x']])).toContain('"Bag;""\'=1+1;x"');
    const started = performance.now();
    writeCsv([['\n'.repeat(200_000)], [' '.repeat(200_000)], ['"'.repeat(200_000)]]);
    expect(performance.now() - started).toBeLessThan(1000);
  });
  it('keeps numbers, empty cells and special signs', () => {
    expect(writeCsv([['a "b"', 'c,d', 'e\nf', 'plain', -5, null]])).toBe(
      '\ufeff"a ""b""","c,d","e\nf",plain,-5,\r\n',
    );
  });
});
