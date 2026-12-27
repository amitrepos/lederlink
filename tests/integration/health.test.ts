import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/health/route';
import { connect, database } from '@/server/db/client';
import { productTypes } from '@/server/db/schema';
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

  it('refuses the same product type twice', async () => {
    const { db, close } = connect(TEST_DATABASE_URL);
    const [bags] = await db.insert(productTypes).values({ name: 'Made-up type' }).returning();
    expect(bags).toEqual({ id: expect.any(Number), name: 'Made-up type' });
    await expect(db.insert(productTypes).values({ name: 'Made-up type' })).rejects.toThrow();
    await close();
  });
});
