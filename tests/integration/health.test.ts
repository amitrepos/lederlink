import { inspect } from 'node:util';
import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/health/route';
import { connect, database, isDuplicate } from '@/server/db/client';
import { hideValuesInErrors } from '@/server/db/safe-errors';
import { productTypes, users } from '@/server/db/schema';
import { checkHealth } from '@/server/health';
import { TEST_DATABASE_URL } from './database';

beforeEach(() => {
  process.loadEnvFile('.env.example');
  vi.stubEnv('DATABASE_URL', TEST_DATABASE_URL);
});

afterAll(() => database(TEST_DATABASE_URL).close());

describe('health check', () => {
  it('answers ok when the database works', async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('answers 503 without details when the database is down', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(database(TEST_DATABASE_URL).db, 'execute').mockRejectedValue(new Error('secret host'));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(await response.text()).toBe('{"ok":false}');
    expect(log).toHaveBeenCalledOnce();
  });

  it('notices a database that cannot be reached', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const connection = connect('postgres://lederlink@127.0.0.1:1/none');
    expect(await checkHealth(connection)).toEqual({ ok: false });
    await connection.close();
  });
});

describe('database', () => {
  it('uses one shared connection', () => {
    expect(database(TEST_DATABASE_URL)).toBe(database(TEST_DATABASE_URL));
  });

  it('survives a dropped connection', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const connection = connect(TEST_DATABASE_URL);
    connection.db.$client.emit('error', new Error('gone'), {} as never);
    expect(log).toHaveBeenCalledWith('Database connection lost:', 'gone');
    expect(await checkHealth(connection)).toEqual({ ok: true });
    await connection.close();
  });

  it('gives up on a query that never ends', () => {
    const connection = connect(TEST_DATABASE_URL);
    expect(connection.db.$client.options).toMatchObject({ query_timeout: 10_000 });
    return connection.close();
  });

  it('keeps personal data and scrambled passwords out of errors [P6]', async () => {
    const { db, close } = connect(TEST_DATABASE_URL);
    const kim = { name: 'Kim Private', email: `kim-${Date.now()}@test.example` };
    const person = { ...kim, userType: 'admin' as const, passwordHash: 'scrambled' };
    const errors = [
      // A repeated email, a row that breaks a rule, a value that does not fit, inside and outside.
      await db
        .transaction(async (tx) => {
          await tx.insert(users).values(person);
          await tx.insert(users).values(person);
        })
        .catch((error: unknown) => error),
      await db
        .insert(users)
        .values({ ...person, userType: 'brand' })
        .catch((error: unknown) => error),
      await db.execute(sql`select ${kim.name}::date`).catch((error: unknown) => error),
    ];
    for (const error of errors) {
      expect(error).toBeInstanceOf(Error);
      expect(inspect(error, { depth: 9, showHidden: true })).not.toMatch(/Kim|kim-|scrambled/);
    }
    expect(isDuplicate(errors[0])).toBe(true);
    expect((errors[1] as Error).message).toMatch(
      /insert into "users"[\s\S]*Reason: .*violates check/,
    );
    expect((errors[2] as Error).message).toContain('Reason: a value does not fit (22');
    await close();
  });

  it('still knows why a query failed after the code was reloaded', async () => {
    hideValuesInErrors();
    const { db, close } = connect(TEST_DATABASE_URL);
    const name = `Reloaded ${Date.now()}`;
    await db.insert(productTypes).values({ name });
    const error = await db
      .insert(productTypes)
      .values({ name })
      .catch((problem: unknown) => problem);
    expect(isDuplicate(error)).toBe(true);
    expect((error as Error).message).toContain('Reason: duplicate key');
    await close();
  });

  it('refuses the same product type twice', async () => {
    const { db, close } = connect(TEST_DATABASE_URL);
    const [bags] = await db.insert(productTypes).values({ name: 'Made-up type' }).returning();
    expect(bags).toEqual({ id: expect.any(Number), name: 'Made-up type' });
    await expect(db.insert(productTypes).values({ name: 'Made-up type' })).rejects.toThrow();
    await close();
  });
});
