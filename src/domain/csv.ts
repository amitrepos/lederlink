import { MOST_LINES } from './import-rows';

/** Far more than an import uses. */
const MOST_CELLS = 100;

/**
 * Reads a CSV file. Excel varies the separator by country, so it is the one used most in the first
 * line that has any. Quoted text and a title above the table do not count.
 * Undefined when there are too many lines.
 */
export function readCsv(bytes: Uint8Array): string[][] | undefined {
  const text = decode(bytes);
  const lines = text
    .slice(0, 10_000)
    .replace(/"(?:[^"]|"")*"/g, '')
    .split(/[\r\n]+/);
  const firstLine = lines.find((line) => /[,;\t]/.test(line)) ?? '';
  const separator = [',', ';', '\t']
    .map((sign) => ({ sign, uses: firstLine.split(sign).length }))
    .reduce((best, next) => (next.uses > best.uses ? next : best)).sign;

  const rows: string[][] = [[]];
  const add = (value: string) => {
    if (rows.at(-1)!.length < MOST_CELLS) rows.at(-1)!.push(value);
  };
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const sign = text[i]!;
    if (quoted) {
      if (sign !== '"') cell += sign;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (sign === '"' && cell === '') quoted = true;
    else if (sign === separator || sign === '\n') {
      add(cell);
      cell = '';
      if (sign === '\n' && rows.push([]) > MOST_LINES + 1) return undefined;
    } else if (sign !== '\r') cell += sign;
  }
  add(cell);
  return rows;
}

/** Older Excel versions do not save CSV files as UTF-8. */
function decode(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export type Value = string | number | null;

/**
 * Excel would run a text that starts like a formula. The apostrophe makes it plain text [E1].
 * In many countries Excel also starts a new cell at a semicolon or tab, even inside a text.
 */
const harmless = (text: string) =>
  text
    .replace(/^(?=[\t\r])/, "'")
    .replace(/(^|[;\t\r\n])((?:"|[^\S;\t\r\n])*)(?=[=+\-@])/g, "$1$2'");

export function writeCsv(rows: Value[][]): string {
  const write = (value: Value) => {
    if (typeof value === 'number') return String(value);
    const text = harmless(value ?? '');
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  // The first character tells Excel that this is UTF-8.
  return `\ufeff${rows.map((row) => row.map(write).join(',')).join('\r\n')}\r\n`;
}
