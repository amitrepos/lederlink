import { sign } from 'node:crypto';
import { z } from 'zod';
import { loadConfig } from '@/config';
import { MOST_LINES } from '@/domain/import-rows';
import { MAX_FILE_MB, megabytes } from '@/domain/files';

const READ_ONLY = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const TOKEN_ADDRESS = 'https://oauth2.googleapis.com/token';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

/** Brands share their sheet with this address. Undefined while Google Sheets is not set up [I2]. */
export const sheetsAddress = () => loadConfig().GOOGLE_SHEETS_KEY?.client_email;

const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Only to Google's own addresses, never to one from the link. */
const ask = (address: string, options: RequestInit = {}) =>
  fetch(address, { ...options, redirect: 'error', signal: AbortSignal.timeout(10_000) });

/** Google exchanges a note signed with our key for a pass that is valid for a short time. */
async function accessPass(key: { client_email: string; private_key: string }): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const note = `${base64({ alg: 'RS256', typ: 'JWT' })}.${base64({
    iss: key.client_email,
    scope: READ_ONLY,
    aud: TOKEN_ADDRESS,
    iat: now,
    exp: now + 600,
  })}`;
  const signature = sign('RSA-SHA256', Buffer.from(note), key.private_key).toString('base64url');
  const response = await ask(TOKEN_ADDRESS, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${note}.${signature}`,
    }),
  });
  if (!response.ok) throw new Error(`Google refused our key: ${response.status}`);
  return z.object({ access_token: z.string() }).parse(await response.json()).access_token;
}

/** Sheets set to American English show the month first. We store dates that cannot be mistaken. */
const clearDate = (cell: string) =>
  cell.replace(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/,
    (_, month: string, day: string, year: string) =>
      `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`,
  );

const about = z.object({
  properties: z.object({ title: z.string(), locale: z.string().default('') }),
  sheets: z.array(z.object({ properties: z.object({ sheetId: z.number(), title: z.string() }) })),
});
const values = z.object({ values: z.array(z.array(z.string())).default([]) });

/** Stops at the size that an uploaded file may have [I1]. */
async function readLimited(response: Response): Promise<unknown> {
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of response.body!) {
    size += part.length;
    if (size > megabytes(MAX_FILE_MB)) return undefined;
    parts.push(part);
  }
  return JSON.parse(Buffer.concat(parts).toString());
}

export type Pulled = { error: string } | { title: string; rows: string[][] };

/** Reads the sheet a brand has shared with us. Nothing is ever written to it [I2]. */
export async function pullSheet(link: string): Promise<Pulled> {
  const key = loadConfig().GOOGLE_SHEETS_KEY;
  if (!key) return { error: 'Google Sheets is not set up yet' };
  const [, id] =
    /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]{20,100})(?:[/?#]|$)/.exec(link) ?? [];
  if (!id) return { error: 'Enter the link of a Google Sheet' };
  try {
    const headers = { Authorization: `Bearer ${await accessPass(key)}` };
    const found = await ask(
      `${SHEETS}/${id}?fields=properties(title,locale),sheets.properties(sheetId,title)`,
      { headers },
    );
    if (found.status === 403 || found.status === 404)
      return {
        error: `Lederlink cannot open this sheet. Ask the brand to share it with ${key.client_email}`,
      };
    if (!found.ok) throw new Error(`Google answered ${found.status}`);
    const { properties, sheets } = about.parse(await found.json());
    // The link names the open tab. Without one, it is the first.
    const tab = Number(/[?#&]gid=(\d+)/.exec(link)?.[1]);
    const sheet = sheets.find(({ properties: { sheetId } }) => sheetId === tab) ?? sheets[0]!;
    const { title } = sheet.properties;
    const area = `'${title.replaceAll("'", "''")}'!A1:AN${MOST_LINES + 1}`;
    const cells = await ask(`${SHEETS}/${id}/values/${encodeURIComponent(area)}`, { headers });
    if (!cells.ok) throw new Error(`Google answered ${cells.status}`);
    const answer = await readLimited(cells);
    const rows = answer === undefined ? [] : values.parse(answer).values;
    if (answer === undefined || rows.length > MOST_LINES)
      return { error: `This sheet is too long. Use one with at most ${MOST_LINES} lines` };
    return {
      title: `${properties.title}, ${title}`.slice(0, 200),
      rows: properties.locale === 'en_US' ? rows.map((row) => row.map(clearDate)) : rows,
    };
  } catch (problem) {
    console.error('Google Sheets:', String(problem));
    return { error: 'Google Sheets did not answer as expected. Try again in a few minutes' };
  }
}
