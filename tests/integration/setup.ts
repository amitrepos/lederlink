import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client, Pool } from 'pg';
import { TEST_DATABASE_URL } from './database';

/** Builds a fresh test database from the real migrations. */
export default async function setup(): Promise<void> {
  const url = new URL(TEST_DATABASE_URL);
  const name = url.pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name))
    throw new Error(`Refusing to reset "${name}": not a test database`);

  url.pathname = '/postgres';
  const admin = new Client({ connectionString: url.href });
  try {
    await admin.connect();
  } catch (error) {
    throw new Error('The database is not running. Open Docker Desktop and run: npm run db:up', {
      cause: error,
    });
  }
  await admin.query(`drop database if exists ${name} with (force)`);
  await admin.query(`create database ${name}`);
  await admin.end();

  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  await migrate(drizzle(pool), { migrationsFolder: 'db/migrations' });
  await pool.end();
}
