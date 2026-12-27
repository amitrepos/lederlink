import { randomBytes } from 'node:crypto';
import { crc32, deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { readSpreadsheet, repack, writeSpreadsheet } from '@/server/spreadsheets';

type Part = {
  name: string;
  text: string | Buffer;
  stored?: boolean;
  /** What its own header claims, instead of the truth. */
  claims?: { packed?: number; unpacked?: number; later?: boolean };
};

/** Packs files by hand, so a test can also pack them wrongly. */
function pack(parts: Part[]): Buffer {
  const bodies: Buffer[] = [];
  const list: Buffer[] = [];
  let start = 0;
  for (const { name, text, stored = false, claims = {} } of parts) {
    const content = Buffer.from(text as string);
    const data = stored ? content : deflateRawSync(content);
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0);
    head.writeUInt16LE(claims.later ? 8 : 0, 6);
    head.writeUInt16LE(stored ? 0 : 8, 8);
    head.writeUInt32LE(crc32(content), 14);
    head.writeUInt32LE(claims.packed ?? data.length, 18);
    head.writeUInt32LE(claims.unpacked ?? content.length, 22);
    head.writeUInt16LE(name.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(stored ? 0 : 8, 10);
    entry.writeUInt32LE(crc32(content), 16);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt32LE(claims.unpacked ?? content.length, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt32LE(start, 42);
    const body = Buffer.concat([head, Buffer.from(name), data]);
    bodies.push(body);
    list.push(entry, Buffer.from(name));
    start += body.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(Buffer.concat(list).length, 12);
  end.writeUInt32LE(start, 16);
  return Buffer.concat([...bodies, ...list, end]);
}

const xml = (text: string) => `<?xml version="1.0" encoding="UTF-8"?>${text}`;
const workbook = (cell: string): Part[] => [
  {
    name: '[Content_Types].xml',
    text: xml(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    ),
  },
  {
    name: 'xl/workbook.xml',
    text: xml(
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="A" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
  },
  {
    name: 'xl/_rels/workbook.xml.rels',
    text: xml(
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    ),
  },
  {
    name: 'xl/worksheets/sheet1.xml',
    text: xml(
      `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><dimension ref="${cell}"/><sheetData><row r="${/\d+/.exec(cell)![0]}"><c r="${cell}"><v>5</v></c></row></sheetData></worksheet>`,
    ),
  },
];
const part = (values: Partial<Part> = {}): Part => ({ name: 'a.xml', text: 'text', ...values });
const large = (megabytes: number, stored = false) =>
  part({ text: Buffer.alloc(megabytes * 1024 * 1024), stored });
const read = (parts: Part[], longest?: number) => readSpreadsheet(pack(parts), 'excel', longest);

describe('Excel files made to harm [I1]', () => {
  it('reads normal ones, packed in any way', async () => {
    const own = await writeSpreadsheet([
      ['Item', 'Größe'],
      ['Tote', 5],
    ]);
    expect(await readSpreadsheet(own, 'excel')).toEqual([
      ['Item', 'Größe'],
      ['Tote', 5],
    ]);
    expect(await read(workbook('A1'))).toEqual([[5]]);
    expect(await read(workbook('A1').map((file) => ({ ...file, stored: true })))).toEqual([[5]]);
  }, 30_000);

  it('counts what really comes out, whatever the file says', () => {
    const claims = { unpacked: 40 };
    expect(repack(pack([large(49)]))).toBeDefined();
    for (const parts of [[large(51)], [large(26), large(26)], [large(26), large(26, true)]])
      expect(repack(pack(parts.map((file) => ({ ...file, claims }))))).toBeUndefined();
  }, 30_000);

  it('passes on only the texts from the list, with their true sizes', async () => {
    // A header that claims a huge size made the library reserve that much memory.
    const claims = { unpacked: 300 * 1024 * 1024 };
    expect(await read(workbook('A1').map((file) => ({ ...file, claims })))).toEqual([[5]]);
    // A file inside another one, which only the library would have found.
    const hidden = pack([part({ name: 'xl/styles.xml', text: 'hidden' })]);
    const box = part({ name: 'a.bin', text: hidden, stored: true });
    const parts = [{ ...box, claims: { packed: 1, later: true } }, ...workbook('A1')];
    const clean = repack(pack(parts))!;
    expect(clean.includes('styles')).toBe(false);
    expect(clean.includes('a.bin')).toBe(false);
    expect(await read(parts)).toEqual([[5]]);
    const between = pack(workbook('A1'));
    expect(repack(Buffer.concat([between, Buffer.from('behind')]))!.includes('behind')).toBe(false);
  }, 30_000);

  it('refuses a long list, and a list that names the same bytes twice', () => {
    const many = (length: number) => pack(Array.from({ length }, () => part()));
    expect(repack(many(1000))).toBeDefined();
    expect(repack(many(1001))).toBeUndefined();
    const text = randomBytes(10_000);
    const shared = pack([part({ text }), part({ text: 'x' })]);
    const second = shared.lastIndexOf('PK\x01\x02', undefined, 'latin1');
    expect(repack(shared)).toBeDefined();
    const first = shared.indexOf('PK\x01\x02', 0, 'latin1');
    shared.copy(shared, second, first, second);
    expect(repack(shared)).toBeUndefined();
  });

  it('refuses what is not packed correctly', async () => {
    const list = pack([part()]);
    list.writeUInt8(0, list.lastIndexOf('PK\x01\x02', undefined, 'latin1'));
    const content = pack([part({ text: 'x'.repeat(100) })]);
    content.fill(255, 35, 38);
    for (const file of [list, content, Buffer.from('nothing'), Buffer.alloc(0)])
      expect(await readSpreadsheet(file, 'excel')).toBeUndefined();
    expect(await read([part()]), 'not a table').toBeUndefined();
  }, 30_000);

  it('survives one cell that would fill the memory, and one that takes too long', async () => {
    expect(await read(workbook('XFD1048576'))).toBeUndefined();
    expect(await read(workbook('A1'), 0)).toBeUndefined();
  }, 30_000);
});
