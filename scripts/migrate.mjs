// Applies new database changes, in order. Safe to run again.
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';

if (!process.env.DATABASE_URL) process.loadEnvFile('.env');
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  await migrate(drizzle(pool), { migrationsFolder: 'db/migrations' });
  console.log('Database is up to date.');
} finally {
  await pool.end();
}
