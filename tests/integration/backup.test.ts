import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { currentDb, database } from '@/server/db/client';
import { brands, files } from '@/server/db/schema';
import { TEST_DATABASE_URL } from './database';
import { addBrand, addOrder, addSupplier, addUser } from './people';

const KEY = 'made up for this test, long enough to be accepted';
const folder = mkdtempSync(join(tmpdir(), 'backup-test-'));
const CHECK = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_restore_test`;
const HALF = `${new URL(TEST_DATABASE_URL).pathname.slice(1)}_half`;
const [saved, uploads] = [join(folder, 'backups'), join(folder, 'uploads')];
const temporary = join(folder, 'temporary');

beforeEach(() => {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
  rmSync(saved, { recursive: true, force: true });
  mkdirSync(temporary, { recursive: true });
});
// Whatever happened, no readable copy stays behind.
afterEach(() => expect(readdirSync(temporary)).toEqual([]));
afterAll(async () => {
  rmSync(folder, { recursive: true });
  await database(TEST_DATABASE_URL).close();
});

const settings = (env: Record<string, string> = {}) => ({
  env: {
    ...process.env,
    DATABASE_URL: TEST_DATABASE_URL,
    UPLOAD_DIR: uploads,
    BACKUP_DIR: saved,
    BACKUP_KEY: KEY,
    TMPDIR: temporary,
    ...env,
  },
});
const run = (script: string, args: string[] = [], env?: Record<string, string>) => {
  const { status, stdout, stderr } = spawnSync('node', [`scripts/${script}.mjs`, ...args], {
    ...settings(env),
    encoding: 'utf8',
  });
  return { ok: status === 0, text: stdout + stderr };
};
const check = (env?: Record<string, string>) => run('restore', ['--check'], env);
const newest = () => join(saved, readdirSync(saved).sort().at(-1)!);
const exists = async (name: string) =>
  (await currentDb().execute(sql`select 1 from pg_database where datname = ${name}`)).rows.length >
  0;

/** A photo in the database and in the folder. */
async function world() {
  const [brand, supplier, admin] = [await addBrand(), await addSupplier(), await addUser()];
  const order = await addOrder(brand.id, supplier.factory.id, admin.id);
  const storageName = `photo-${order.id}`;
  mkdirSync(uploads, { recursive: true });
  writeFileSync(join(uploads, storageName), 'the picture');
  const present = await currentDb().select().from(files);
  for (const file of present) writeFileSync(join(uploads, file.key), 'another');
  const { rows } = await currentDb().execute(sql`select stored_copy from imports`);
  for (const { stored_copy } of rows) writeFileSync(join(uploads, String(stored_copy)), 'import');
  await currentDb().insert(files).values({
    orderId: order.id,
    kind: 'other',
    key: storageName,
    name: 'a.pdf',
    type: 'pdf',
    uploadedBy: admin.id,
  });
  return { brand, storageName };
}

describe('backups [C3]', () => {
  it('are encrypted, can be restored, and bring back everything', async () => {
    const { brand, storageName } = await world();
    expect(run('backup')).toEqual({ ok: true, text: expect.stringContaining(', encrypted') });
    expect(readdirSync(newest()).sort()).toEqual(['database.dump.enc', 'files.tgz.enc']);
    for (const file of readdirSync(newest())) {
      const content = readFileSync(join(newest(), file));
      expect(content.includes(brand.name)).toBe(false);
      expect(content.includes('PGDMP')).toBe(false);
    }
    expect(check()).toEqual({ ok: true, text: expect.stringMatching(/works: \d+ users/) });
    expect(await exists(CHECK)).toBe(false);

    const name = `restored_${Date.now()}_test`;
    const target = `restored-${name}`;
    try {
      const backup = readdirSync(saved)[0]!;
      expect(run('restore', [backup, name]).text).toContain(`Database: ${name}`);
      expect(readFileSync(join(target, storageName), 'utf8')).toBe('the picture');
      const url = new URL(TEST_DATABASE_URL);
      url.pathname = name;
      vi.resetModules();
      const { connect } = await import('@/server/db/client');
      const restored = connect(url.href);
      const names = await restored.db.select({ name: brands.name }).from(brands);
      await restored.close();
      expect(names).toContainEqual({ name: brand.name });
      // Never over something that is there.
      expect(run('restore', [backup, name])).toEqual({
        ok: false,
        text: expect.stringContaining('exists already'),
      });
      expect(await exists(name)).toBe(true);
      expect(existsSync(join(target, storageName))).toBe(true);
    } finally {
      rmSync(target, { recursive: true, force: true });
      await currentDb().execute(sql.raw(`drop database if exists ${name} with (force)`));
    }
  }, 60_000);

  it('work without a key on this computer, but not on a real server', async () => {
    await world();
    expect(run('backup', [], { BACKUP_KEY: '' }).ok).toBe(true);
    expect(readdirSync(newest()).sort()).toEqual(['database.dump', 'files.tgz']);
    expect(check({ BACKUP_KEY: '' }).ok).toBe(true);
    const real = { BACKUP_KEY: '', SITE_URL: 'https://lederlink.example' };
    expect(run('backup', [], real)).toEqual({
      ok: false,
      text: expect.stringContaining('must be encrypted'),
    });
    for (const SITE_URL of ['', 'http://lederlink.example'])
      expect(run('backup', [], { BACKUP_KEY: '', SITE_URL }).text).toContain('must be encrypted');
    expect(run('backup', [], { BACKUP_KEY: 'short' }).text).toContain('at least 32 characters');
    expect(readdirSync(saved)).toHaveLength(1);
  }, 60_000);

  it('are refused when damaged, incomplete or opened with another key, and leave nothing', async () => {
    const { storageName } = await world();
    rmSync(join(uploads, storageName));
    run('backup');
    expect(check().text).toContain('1 files are missing in it');
    const target = [readdirSync(saved)[0]!, HALF];
    expect(run('restore', target).ok).toBe(false);
    expect(await exists(HALF)).toBe(false);
    expect(existsSync(`restored-${HALF}`)).toBe(false);

    expect(check({ BACKUP_KEY: `${KEY}!` }).text).toContain('the key is wrong');
    expect(check({ BACKUP_KEY: '' }).text).toContain('set BACKUP_KEY');
    const [dump, pack] = [join(newest(), 'database.dump.enc'), join(newest(), 'files.tgz.enc')];
    renameSync(dump, `${dump}.kept`);
    expect(check().text).toContain('database.dump is missing');
    // Exchanged files, one changed byte, and a file that was cut off.
    writeFileSync(dump, readFileSync(pack));
    expect(check().text).toContain('damaged');
    const changed = readFileSync(`${dump}.kept`);
    changed[1000]! ^= 1;
    writeFileSync(dump, changed);
    expect(check().text).toMatch(/damaged.*Your present data was not touched/);
    writeFileSync(dump, changed.subarray(0, 20));
    expect(check()).toEqual({ ok: false, text: expect.stringContaining('damaged') });
    expect(await exists(CHECK)).toBe(false);
  }, 60_000);

  it('are not accepted unencrypted or from another day when there is a key', async () => {
    await world();
    run('backup', [], { BACKUP_KEY: '' });
    const plain = newest();
    expect(check().text).toContain('it is not encrypted. If you trust it, add --not-encrypted');
    expect(run('restore', ['--check', '--not-encrypted']).ok).toBe(true);
    // A real one with an unencrypted file next to it: that file is not used.
    renameSync(plain, join(folder, 'plain'));
    run('backup');
    writeFileSync(join(newest(), 'database.dump'), 'made by someone else');
    expect(check().ok).toBe(true);
    // An old encrypted file that is passed off as a newer one.
    const later = join(saved, '2099-01-01T00-00-00');
    const today = newest();
    mkdirSync(later);
    for (const file of ['database.dump.enc', 'files.tgz.enc'])
      copyFileSync(join(today, file), join(later, file));
    expect(check()).toEqual({ ok: false, text: expect.stringContaining('from another backup') });
    rmSync(join(folder, 'plain'), { recursive: true });
  }, 60_000);

  it('are kept for 14 days, whatever number that is', () => {
    const daysAgo = (days: number) =>
      new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 19).replaceAll(':', '-');
    const kept = Array.from({ length: 20 }, (_, i) => daysAgo(i / 2 + 0.1));
    const old = [daysAgo(14.1), `${daysAgo(1.1)}.unfinished`];
    const all = [...kept, daysAgo(13.9), `${daysAgo(0.9)}.unfinished`, 'my own notes'];
    for (const name of [...all, ...old]) mkdirSync(join(saved, name), { recursive: true });
    expect(run('backup').ok).toBe(true);
    const left = readdirSync(saved);
    expect(left).toEqual(expect.arrayContaining(all));
    for (const name of old) expect(left).not.toContain(name);
    expect(left).toHaveLength(all.length + 1);
  }, 60_000);

  it('never lose the newest three, however old they are', () => {
    const old = ['2020-01-01', '2020-01-02', '2020-01-03', '2020-01-04'].map(
      (day) => `${day}T00-00-00`,
    );
    for (const name of old) mkdirSync(join(saved, name), { recursive: true });
    expect(run('backup').ok).toBe(true);
    expect(readdirSync(saved).sort().slice(0, -1)).toEqual(old.slice(1));
  }, 60_000);

  it('that fail say so, and remove their unfinished part', async () => {
    const { storageName } = await world();
    mkdirSync(saved);
    const failed = (reason: string) => ({ ok: false, text: expect.stringContaining(reason) });
    const missing = TEST_DATABASE_URL.replace(/[^/]+$/, 'not_there_test');
    expect(run('backup', [], { DATABASE_URL: missing })).toEqual(failed('it stopped at: docker'));
    expect(run('backup', [], { UPLOAD_DIR: join(folder, 'typo') })).toEqual(
      failed('the folder in UPLOAD_DIR does not exist'),
    );
    expect(existsSync(join(folder, 'typo'))).toBe(false);
    chmodSync(join(uploads, storageName), 0);
    expect(run('backup')).toEqual(failed('it stopped at: tar'));
    chmodSync(join(uploads, storageName), 0o600);
    expect(readdirSync(saved)).toEqual([]);
    expect(check().text).toContain('Choose a backup: there is none');
  }, 60_000);

  it('that are stopped halfway leave nothing readable behind', async () => {
    await world();
    run('backup');
    const child = spawn('node', ['scripts/restore.mjs', '--check'], settings());
    let text = '';
    child.stderr!.on('data', (data) => (text += data));
    await vi.waitFor(() => expect(readdirSync(temporary)).toHaveLength(1), {
      timeout: 20_000,
      interval: 5,
    });
    child.kill('SIGTERM');
    expect((await once(child, 'exit'))[0]).toBe(1);
    expect(text).toContain('it was stopped');
    expect(await exists(CHECK)).toBe(false);
  }, 60_000);

  it('never remove a database or folder that was there before', async () => {
    await world();
    run('backup');
    const backup = readdirSync(saved)[0]!;
    expect(run('restore', [backup, CHECK]).text).toContain('This name is for the check');
    // Two at the same moment with the same name: one works, and the other must not remove it.
    const both = [1, 2].map(() => spawn('node', ['scripts/restore.mjs', backup, HALF], settings()));
    try {
      const codes = await Promise.all(both.map(async (child) => (await once(child, 'exit'))[0]));
      expect(codes.sort()).toEqual([0, 1]);
      expect(await exists(HALF)).toBe(true);
      expect(readdirSync(`restored-${HALF}`).length).toBeGreaterThan(0);
    } finally {
      rmSync(`restored-${HALF}`, { recursive: true, force: true });
      await currentDb().execute(sql.raw(`drop database if exists ${HALF} with (force)`));
    }
  }, 60_000);
});
