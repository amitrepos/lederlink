import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '@/config';

const example = parseEnv(readFileSync('.env.example', 'utf8')) as Record<string, string>;

describe('settings [W6]', () => {
  it('accepts .env.example as it is', () => {
    expect(loadConfig(example)).toEqual({
      SITE_URL: 'http://localhost:3000',
      COMPANY_NAME: 'Lederlink (placeholder)',
      COMPANY_ADDRESS: 'Address to follow, Berlin',
      CONTACT_EMAIL: 'hello@lederlink.example',
      CONTACT_WHATSAPP: '+49 000 000000',
      DATABASE_URL: 'postgres://lederlink@127.0.0.1:5433/lederlink',
      UPLOAD_DIR: './uploads',
      SECRET_KEY: undefined,
      EMAIL_ENABLED: false,
      EMAIL_API_KEY: undefined,
      GOOGLE_SHEETS_KEY: undefined,
      FIRST_ADMIN_EMAIL: undefined,
    });
  });

  it('stores the first admin in lower case, like every login [L7]', () => {
    const settings = loadConfig({ ...example, FIRST_ADMIN_EMAIL: 'Kim@Test.example' });
    expect(settings.FIRST_ADMIN_EMAIL).toBe('kim@test.example');
    expect(loadConfig({ ...example, FIRST_ADMIN_EMAIL: undefined }).FIRST_ADMIN_EMAIL).toBe(
      undefined,
    );
  });

  it('reads the real environment by default, each time it is called', () => {
    for (const [key, value] of Object.entries(example)) process.env[key] = value;
    process.env.COMPANY_NAME = 'First name';
    expect(loadConfig().COMPANY_NAME).toBe('First name');
    process.env.COMPANY_NAME = 'Second name';
    expect(loadConfig().COMPANY_NAME).toBe('Second name');
  });

  it.each([
    'SITE_URL',
    'COMPANY_NAME',
    'COMPANY_ADDRESS',
    'CONTACT_EMAIL',
    'CONTACT_WHATSAPP',
    'DATABASE_URL',
    'UPLOAD_DIR',
    'EMAIL_ENABLED',
  ])('names %s when it is missing', (key) => {
    expect(() => loadConfig({ ...example, [key]: undefined })).toThrow(`- ${key}: `);
  });

  it.each([
    ['SITE_URL', ''],
    ['SITE_URL', 'lederlink.example'],
    ['SITE_URL', 'localhost:3000'],
    ['SITE_URL', 'javascript:alert(1)'],
    ['SITE_URL', 'xhttp://lederlink.example'],
    ['SITE_URL', 'httpsx://lederlink.example'],
    ['COMPANY_NAME', '   '],
    ['COMPANY_ADDRESS', ''],
    ['CONTACT_EMAIL', 'not-an-email'],
    ['CONTACT_WHATSAPP', '0170 1234567'],
    ['CONTACT_WHATSAPP', 'x+49 000 000000'],
    ['CONTACT_WHATSAPP', '+49 000 000000x'],
    ['DATABASE_URL', 'mysql://localhost/lederlink'],
    ['DATABASE_URL', 'xpostgres://localhost/lederlink'],
    ['DATABASE_URL', 'postgresx://localhost/lederlink'],
    ['EMAIL_ENABLED', 'yes'],
    ['FIRST_ADMIN_EMAIL', 'not-an-email'],
  ])('refuses %s = "%s"', (key, value) => {
    expect(() => loadConfig({ ...example, [key]: value })).toThrow(`- ${key}: `);
  });

  it('lists every problem, one per line, with a hint', () => {
    expect(() => loadConfig({ ...example, COMPANY_NAME: '', CONTACT_WHATSAPP: 'none' })).toThrow(
      /^Settings are missing or wrong\. Check the \.env file:\n- COMPANY_NAME: .+\n- CONTACT_WHATSAPP: use the form \+49 000 000000$/,
    );
  });

  it('accepts both spellings of a Postgres address', () => {
    const url = 'postgresql://localhost/lederlink';
    expect(loadConfig({ ...example, DATABASE_URL: url }).DATABASE_URL).toBe(url);
  });

  it('accepts a secure site address', () => {
    const url = 'https://lederlink.example';
    const SECRET_KEY = 'x'.repeat(32);
    expect(loadConfig({ ...example, SITE_URL: url, SECRET_KEY })).toMatchObject({
      SITE_URL: url,
      SECRET_KEY,
    });
  });

  it.each(['http://localhost:3000', 'http://127.0.0.1:3100', 'http://[::1]:3000'])(
    'needs no HTTPS on this computer: %s',
    (SITE_URL) => expect(loadConfig({ ...example, SITE_URL }).SITE_URL).toBe(SITE_URL),
  );

  it.each(['http://lederlink.example', 'http://localhost.lederlink.example', 'http://10.0.0.1'])(
    'needs HTTPS everywhere else: %s [L4]',
    (SITE_URL) =>
      expect(() => loadConfig({ ...example, SITE_URL })).toThrow(
        '- SITE_URL: must start with https:// on a real server',
      ),
  );

  it('needs a long secret on a real server [L4]', () => {
    for (const SECRET_KEY of [undefined, '', 'x'.repeat(31)])
      expect(() =>
        loadConfig({ ...example, SITE_URL: 'https://lederlink.example', SECRET_KEY }),
      ).toThrow('- SECRET_KEY: needs at least 32 characters on a real server');
  });

  it('removes stray spaces', () => {
    const config = loadConfig({
      ...example,
      COMPANY_NAME: ' Lederlink ',
      EMAIL_API_KEY: ' abc ',
    });
    expect(config.COMPANY_NAME).toBe('Lederlink');
    expect(config.EMAIL_API_KEY).toBe('abc');
  });

  it('reads the key file from Google, as text or on one line [I2]', () => {
    const key = { client_email: 'reader@lederlink.example', private_key: 'made up' };
    const json = JSON.stringify({ ...key, type: 'service_account' });
    for (const value of [json, Buffer.from(json).toString('base64')])
      expect(loadConfig({ ...example, GOOGLE_SHEETS_KEY: value }).GOOGLE_SHEETS_KEY).toEqual(key);
    for (const value of ['abc', '{}', '{"client_email":"x"}'])
      expect(() => loadConfig({ ...example, GOOGLE_SHEETS_KEY: value })).toThrow(
        '- GOOGLE_SHEETS_KEY: is not a key file from Google',
      );
  });

  it('needs an email key only when email is on', () => {
    expect(() => loadConfig({ ...example, EMAIL_ENABLED: 'true' })).toThrow(
      '- EMAIL_API_KEY: needed when EMAIL_ENABLED is true',
    );
    const config = loadConfig({ ...example, EMAIL_ENABLED: 'true', EMAIL_API_KEY: 'abc' });
    expect(config).toMatchObject({ EMAIL_ENABLED: true, EMAIL_API_KEY: 'abc' });
  });

  it('never shows the wrong value, because it could be a secret', () => {
    const url = new URL('mysql://host/db');
    url.password = 'hunter2';
    expect(() => loadConfig({ ...example, DATABASE_URL: url.href })).toThrow(
      expect.not.objectContaining({ message: expect.stringContaining('hunter2') }),
    );
  });
});
