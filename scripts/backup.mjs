// Saves the database and all uploaded files in backups/<time>: npm run backup [C3]
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const KEEP = 14;
const COMPLETE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;

if (!process.env.DATABASE_URL) process.loadEnvFile('.env');
const url = new URL(process.env.DATABASE_URL);
const uploads = resolve(process.env.UPLOAD_DIR);
const name = new Date().toISOString().slice(0, 19).replaceAll(':', '-');
// Unfinished backups have another name, so they are never mistaken for a good one.
const folder = join('backups', `${name}.unfinished`);
mkdirSync(folder, { recursive: true, mode: 0o700 });

const run = (output, command, ...args) => {
  const { status } = spawnSync(command, args, { stdio: ['ignore', output, 'inherit'] });
  if (status !== 0) {
    console.error(`The backup failed at: ${command}`);
    process.exit(1);
  }
};

// The database first. Files are only ever added, so none that it mentions can be missing.
const dump = openSync(join(folder, 'database.dump'), 'wx', 0o600);
const login = ['-U', url.username, url.pathname.slice(1)];
run(dump, 'docker', 'compose', 'exec', '-T', 'db', 'pg_dump', '--format=custom', ...login);
closeSync(dump);

mkdirSync(uploads, { recursive: true, mode: 0o700 });
run('inherit', 'tar', '-czf', join(folder, 'files.tgz'), '-C', dirname(uploads), basename(uploads));
renameSync(folder, join('backups', name));
console.log(`Saved backups/${name}`);

// Only finished backups made by this script are removed, the oldest first.
const old = readdirSync('backups')
  .filter((entry) => COMPLETE.test(entry) && existsSync(join('backups', entry, 'database.dump')))
  .sort()
  .slice(0, -KEEP);
for (const entry of old) rmSync(join('backups', entry), { recursive: true });
