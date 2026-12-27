// Brings a backup back, always into a new database, so nothing is ever overwritten [C3].
//   npm run backup:check                              tests the newest backup, then cleans up
//   npm run backup:restore -- <backup> <new name>     restores it and keeps it
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, openSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import pg from 'pg';

const stop = (reason) => {
  console.error(reason);
  process.exit(1);
};
const run = (input, command, ...args) => {
  const { status } = spawnSync(command, args, { stdio: [input, 'inherit', 'inherit'] });
  if (status !== 0) throw new Error(`Restoring failed at: ${command}`);
};

if (!process.env.DATABASE_URL) process.loadEnvFile('.env');
const url = new URL(process.env.DATABASE_URL);
const checking = process.argv[2] === '--check';
const finished = readdirSync('backups').filter((entry) => /^[\dT-]+$/.test(entry));
const backup = checking ? finished.sort().at(-1) : process.argv[2];
const name = checking ? 'lederlink_restore_test' : process.argv[3];
if (!finished.includes(backup)) stop(`Choose a backup: ${finished.join(', ') || 'there is none'}`);
if (!/^[a-z][a-z0-9_]{2,50}$/.test(name ?? '')) stop('Choose a name for the new database');

const connect = async (database) => {
  const client = new pg.Client({ connectionString: new URL(`/${database}`, url).href });
  await client.connect();
  return client;
};
const admin = await connect('postgres');
if (checking) await admin.query(`drop database if exists ${name} with (force)`);
// This fails when the database exists, so a running one cannot be replaced by mistake.
await admin.query(`create database ${name}`);

const files = checking ? mkdtempSync(join(tmpdir(), 'restore-')) : resolve(`restored-${name}`);
try {
  mkdirSync(files, { recursive: true, mode: 0o700 });
  const dump = openSync(join('backups', backup, 'database.dump'));
  const options = ['--exit-on-error', '--no-owner', '-U', url.username, '-d', name];
  run(dump, 'docker', 'compose', 'exec', '-T', 'db', 'pg_restore', ...options);
  run(
    'ignore',
    'tar',
    '-xzf',
    join('backups', backup, 'files.tgz'),
    '-C',
    files,
    '--strip-components=1',
  );

  // Every file that the database mentions must be there too.
  const restored = await connect(name);
  const { rows } = await restored.query(
    'select storage_name as key from files union all select stored_copy from imports',
  );
  const { rows: counts } = await restored.query(
    'select (select count(*) from users)::int as users, (select count(*) from orders)::int as orders',
  );
  await restored.end();
  const present = new Set(readdirSync(files));
  const missing = rows.filter(({ key }) => !present.has(key));
  if (missing.length) throw new Error(`${missing.length} files are missing in this backup`);
  if (counts[0].users === 0) throw new Error('This backup has no users');
  console.log(
    `Backup ${backup} works: ${counts[0].users} users, ${counts[0].orders} orders, ${rows.length} files.`,
  );
  if (!checking) console.log(`Database: ${name}. Files: ${files}`);
} catch (problem) {
  console.error(problem.message);
  process.exitCode = 1;
} finally {
  if (checking) {
    await admin.query(`drop database if exists ${name} with (force)`);
    rmSync(files, { recursive: true });
  }
  await admin.end();
}
