import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export function connect(url: string) {
  const pool = new Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 3000,
    // A frozen database gives an error instead of a page that never loads.
    query_timeout: 10_000,
  });
  // Without this, a dropped idle connection would stop the whole server.
  pool.on('error', (error) => console.error('Database connection lost:', error.message));
  return { db: drizzle(pool, { schema, casing: 'snake_case' }), close: () => pool.end() };
}

export type Connection = ReturnType<typeof connect>;

let shared: Connection | undefined;

/** One shared connection pool for the whole server. */
export function database(url: string): Connection {
  shared ??= connect(url);
  return shared;
}
