import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import { crc32, inflateRawSync } from 'node:zlib';
import writeExcel from 'write-excel-file/node';
import { readCsv, type Value } from '@/domain/csv';
import { megabytes } from '@/domain/files';
import type { Cell } from '@/domain/import-rows';

const MOST_UNPACKED_MB = 50;
const MOST_PARTS = 1000;
const MOST_MEMORY_MB = 256;
const LONGEST_MS = 15_000;

type Part = { name: string; content: Buffer };

/**
 * An Excel file is a set of packed files. A tiny one can unpack to one that fills the memory, and
 * can say wrong things about its sizes. So the texts in it are unpacked here, up to a limit, and
 * everything else is left behind. Undefined when it is not packed correctly or too large.
 */
function unpack(file: Buffer): Part[] | undefined {
  try {
    const parts: Part[] = [];
    let room = megabytes(MOST_UNPACKED_MB);
    // Together the parts cannot be larger than the file, unless some use the same bytes.
    let unread = file.length;
    const end = file.lastIndexOf('PK\x05\x06', undefined, 'latin1');
    let at = file.readUInt32LE(end + 16);
    const count = file.readUInt16LE(end + 10);
    if (count > MOST_PARTS) return undefined;
    for (let left = count; left > 0; left--) {
      if (file.readUInt32LE(at) !== 0x02014b50) return undefined;
      const nameEnd = at + 46 + file.readUInt16LE(at + 28);
      const name = file.toString('utf8', at + 46, nameEnd);
      if (/\.(xml|rels)$/i.test(name)) {
        const start = file.readUInt32LE(at + 42);
        const from = start + 30 + file.readUInt16LE(start + 26) + file.readUInt16LE(start + 28);
        const size = file.readUInt32LE(at + 20);
        unread -= size;
        if (unread < 0) return undefined;
        const packed = file.subarray(from, from + size);
        const isPacked = file.readUInt16LE(at + 10) !== 0;
        const content = isPacked ? inflateRawSync(packed, { maxOutputLength: room }) : packed;
        room -= content.length;
        if (room <= 0) return undefined;
        parts.push({ name, content });
      }
      at = nameEnd + file.readUInt16LE(at + 30) + file.readUInt16LE(at + 32);
    }
    return parts;
  } catch {
    return undefined;
  }
}

/** A new, plain file with correct sizes. The library that reads it never sees the original. */
function pack(parts: Part[]): Buffer {
  const files: Buffer[] = [];
  const list: Buffer[] = [];
  let start = 0;
  for (const { name, content } of parts) {
    const title = Buffer.from(name);
    // Both headers have the same 26 bytes in the middle: version, method, time, check and sizes.
    const facts = Buffer.alloc(26);
    facts.writeUInt16LE(20, 0);
    facts.writeUInt32LE(crc32(content), 10);
    facts.writeUInt32LE(content.length, 14);
    facts.writeUInt32LE(content.length, 18);
    facts.writeUInt16LE(title.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(start, 10);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), facts, title, content);
    list.push(Buffer.from('PK\x01\x02\x14\x00', 'latin1'), facts, place, title);
    start += 30 + title.length + content.length;
  }
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(
    list.reduce((sum, { length }) => sum + length, 0),
    12,
  );
  end.writeUInt32LE(start, 16);
  return Buffer.concat([...files, ...list, end]);
}

/** The same Excel file without anything that could do harm while it is unpacked. */
export function repack(file: Buffer): Buffer | undefined {
  const parts = unpack(file);
  return parts && pack(parts);
}

/** Runs beside the website, so a file made to fill the memory or to never end cannot stop it. */
const READER = `
const { parentPort, workerData } = require('node:worker_threads');
const { readSheet } = require('node:module').createRequire(workerData.project)('read-excel-file/node');
readSheet(Buffer.from(workerData.file)).then((rows) => parentPort.postMessage(rows));
`;

const readExcel = (file: Uint8Array, longest: number) =>
  new Promise<Cell[][] | undefined>((resolve) => {
    const worker = new Worker(READER, {
      eval: true,
      workerData: { file, project: join(process.cwd(), 'package.json') },
      resourceLimits: { maxOldGenerationSizeMb: MOST_MEMORY_MB },
    });
    const timer = setTimeout(() => void worker.terminate(), longest);
    worker.once('message', resolve);
    worker.once('error', () => resolve(undefined));
    worker.once('exit', () => {
      clearTimeout(timer);
      resolve(undefined);
    });
  });

/** The first sheet. Formulas are never run: only their last results are read [I1]. */
export async function readSpreadsheet(
  bytes: Uint8Array,
  type: 'excel' | 'csv',
  longest = LONGEST_MS,
): Promise<Cell[][] | undefined> {
  if (type === 'csv') return bytes.includes(0) ? undefined : readCsv(bytes);
  const clean = repack(Buffer.from(bytes));
  return clean && readExcel(clean, longest);
}

/** Every text is stored as text, so Excel does not run it [E1]. */
export const writeSpreadsheet = (rows: Value[][]): Promise<Buffer> => {
  const [headings, ...others] = rows;
  return writeExcel(
    [
      headings!.map((value) => ({ value: String(value), fontWeight: 'bold' as const })),
      ...others.map((row) =>
        row.map((value) =>
          value === null
            ? null
            : typeof value === 'number'
              ? { value, type: Number }
              : { value, type: String },
        ),
      ),
    ],
    { columns: headings!.map(() => ({ width: 20 })), stickyRowsCount: 1 },
  ).toBuffer();
};
