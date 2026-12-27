import { generateKeyPairSync, verify } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pullSheet, sheetsAddress } from '@/server/google-sheets';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ADDRESS = 'reader@lederlink.example';
const ID = 'a'.repeat(44);
const LINK = `https://docs.google.com/spreadsheets/d/${ID}/edit?gid=7#gid=7`;
const FILE = {
  properties: { title: 'Orders' },
  sheets: [
    { properties: { sheetId: 0, title: 'Old' } },
    { properties: { sheetId: 7, title: "Brand's list" } },
  ],
};
const google = vi.fn<(address: string, options: RequestInit) => Promise<Response>>();
const answer =
  (body: unknown, status = 200) =>
  async () =>
    Response.json(body, { status });

beforeEach(() => {
  process.loadEnvFile('.env.example');
  const key = privateKey.export({ type: 'pkcs8', format: 'pem' });
  vi.stubEnv('GOOGLE_SHEETS_KEY', JSON.stringify({ client_email: ADDRESS, private_key: key }));
  vi.stubGlobal('fetch', google);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  google.mockReset();
  google.mockImplementationOnce(answer({ access_token: 'pass' }));
});
afterEach(() => vi.unstubAllGlobals());

describe('reading a Google Sheet [I2]', () => {
  it('reads the tab from the link with a read-only pass', async () => {
    google.mockImplementationOnce(answer(FILE)).mockImplementationOnce(answer({ values: [['a']] }));
    expect(await pullSheet(LINK)).toEqual({ title: "Orders, Brand's list", rows: [['a']] });

    const [token, about, values] = google.mock.calls;
    expect(token![0]).toBe('https://oauth2.googleapis.com/token');
    const note = (token![1].body as URLSearchParams).get('assertion')!.split('.');
    const signature = Buffer.from(note[2]!, 'base64url');
    expect(verify('RSA-SHA256', Buffer.from(`${note[0]}.${note[1]}`), publicKey, signature)).toBe(
      true,
    );
    const claims = JSON.parse(Buffer.from(note[1]!, 'base64url').toString());
    expect(claims).toMatchObject({
      iss: ADDRESS,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
    });
    expect(claims.exp - claims.iat).toBe(600);
    expect(about![0]).toContain(`https://sheets.googleapis.com/v4/spreadsheets/${ID}?`);
    expect(decodeURIComponent(values![0])).toContain("/values/'Brand''s list'!A1:AN5001");
    for (const [, options] of [about!, values!]) {
      expect(options.headers).toEqual({ Authorization: 'Bearer pass' });
      expect(options.method, 'never writes').toBeUndefined();
      expect(options.redirect).toBe('error');
    }
  });

  it('refuses a sheet that is too long, instead of leaving out orders', async () => {
    const lines = (length: number) => answer({ values: Array(length).fill(['a']) });
    google.mockImplementationOnce(answer(FILE)).mockImplementationOnce(lines(5001));
    expect(await pullSheet(LINK)).toEqual({ error: expect.stringContaining('at most 5000 lines') });
    google.mockImplementationOnce(answer({ access_token: 'pass' }));
    google.mockImplementationOnce(answer(FILE)).mockImplementationOnce(lines(5000));
    expect((await pullSheet(LINK)) as { rows: unknown[] }).toHaveProperty('rows.length', 5000);
  });

  it('stops reading an answer that is too large', async () => {
    google.mockImplementationOnce(answer(FILE));
    google.mockImplementationOnce(answer({ values: [['x'.repeat(10 * 1024 * 1024)]] }));
    expect(await pullSheet(LINK)).toEqual({ error: expect.stringContaining('too long') });
  });

  it.each([
    ['en_US', '2027-01-05'],
    ['de_DE', '1/5/2027'],
  ])('reads dates of a sheet set to %s', async (locale, date) => {
    const file = { ...FILE, properties: { title: 'Orders', locale } };
    google.mockImplementationOnce(answer(file));
    google.mockImplementationOnce(answer({ values: [['1/5/2027', '1/5/2027 or later']] }));
    expect(await pullSheet(LINK)).toMatchObject({ rows: [[date, '1/5/2027 or later']] });
  });

  it('takes the first tab when the link names none, also an empty one', async () => {
    google.mockImplementationOnce(answer(FILE)).mockImplementationOnce(answer({}));
    const link = `https://docs.google.com/spreadsheets/d/${ID}`;
    expect(await pullSheet(link)).toEqual({ title: 'Orders, Old', rows: [] });
  });

  it.each([
    '',
    `https://evil.example/spreadsheets/d/${ID}`,
    `https://docs.google.com.evil.example/spreadsheets/d/${ID}`,
    `http://docs.google.com/spreadsheets/d/${ID}`,
    'https://docs.google.com/spreadsheets/d/short',
  ])('asks nobody for the link %j', async (link) => {
    expect(await pullSheet(link)).toEqual({ error: 'Enter the link of a Google Sheet' });
    expect(google).not.toHaveBeenCalled();
  });

  it.each([403, 404])('says with whom to share it after answer %i', async (status) => {
    google.mockImplementationOnce(answer({}, status));
    expect(await pullSheet(LINK)).toEqual({ error: expect.stringContaining(ADDRESS) });
  });

  it('explains other problems without details', async () => {
    const problem = { error: expect.stringContaining('did not answer as expected') };
    google.mockImplementationOnce(answer({}, 500));
    expect(await pullSheet(LINK)).toEqual(problem);
    google.mockImplementationOnce(answer({ access_token: 'x' }));
    google.mockImplementationOnce(answer(FILE)).mockImplementationOnce(answer({}, 500));
    expect(await pullSheet(LINK)).toEqual(problem);
    google.mockImplementationOnce(answer({}, 401));
    expect(await pullSheet(LINK)).toEqual(problem);
  });

  it('is off without a key', async () => {
    expect(sheetsAddress()).toBe(ADDRESS);
    vi.stubEnv('GOOGLE_SHEETS_KEY', '');
    expect(sheetsAddress()).toBeUndefined();
    expect(await pullSheet(LINK)).toEqual({ error: 'Google Sheets is not set up yet' });
  });
});
