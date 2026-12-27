// Brings a backup back, always into a new database, so nothing is ever overwritten [C3].
//   npm run backup:check                              tests the newest backup, then cleans up
//   npm run backup:restore -- <backup> <new name>     restores it and keeps it
// With BACKUP_KEY set, only encrypted backups are accepted. To open an older one: --not-encrypted
import { existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import {
  COMPLETE,
  connect,
  database,
  databaseContainer,
  FOLDER,
  goOn,
  key,
  mentioned,
  run,
  stop,
  unseal,
  url,
} from './backup-tools.mjs';

const OPEN = '--not-encrypted';
const [first, second] = process.argv.slice(2).filter((word) => word !== OPEN);
const plainAllowed = !key || process.argv.includes(OPEN);
const checking = first === '--check';
const CHECK_NAME = `${database}_restore_test`;
const finished = existsSync(FOLDER)
  ? readdirSync(FOLDER)
      .filter((entry) => COMPLETE.test(entry))
      .sort()
  : [];
const backup = checking ? finished.at(-1) : first;
const name = checking ? CHECK_NAME : second;
if (!finished.includes(backup)) stop(`Choose a backup: ${finished.join(', ') || 'there is none'}`);
if (!/^[a-z][a-z0-9_]{2,50}$/.test(name ?? '')) stop('Choose a name for the new database');
if (!checking && name === CHECK_NAME) stop('This name is for the check, which deletes it again');
const container = databaseContainer();

const admin = await connect('postgres');
const target = resolve(process.env.RESTORE_DIR || '.', `restored-${name}`);
if (checking) await admin.query(`drop database if exists ${name} with (force)`);
const { rowCount } = await admin.query('select from pg_database where datname = $1', [name]);
if (rowCount || (!checking && existsSync(target)))
  stop(`"${name}" exists already. Choose another name, so nothing is overwritten`);

// Readable copies are only here, and only for as long as this runs.
const work = mkdtempSync(join(tmpdir(), 'restore-'));
const files = checking ? join(work, 'files') : target;
const readable = async (file) => {
  const path = join(FOLDER, backup, file);
  // Someone without the key could put an unencrypted one there, so it is never taken silently.
  if (plainAllowed && existsSync(path)) return path;
  if (!existsSync(`${path}.enc`))
    throw new Error(
      existsSync(path) ? `it is not encrypted. If you trust it, add ${OPEN}` : `${file} is missing`,
    );
  if (!key) throw new Error('it is encrypted: set BACKUP_KEY');
  await unseal(`${path}.enc`, `${backup}/${file}`, join(work, file));
  return join(work, file);
};

// Only what this run made itself may be removed again.
const made = { database: false, files: false };
let good = false;
try {
  // Both are unlocked before anything is created.
  const [dump, pack] = [await readable('database.dump'), await readable('files.tgz')];
  await admin.query(`create database ${name}`);
  made.database = true;
  mkdirSync(files, { mode: 0o700 });
  made.files = true;
  const options = ['--exit-on-error', '--no-owner', '-U', url.username, '-d', name];
  await run(openSync(dump), 'docker', 'exec', '-i', container, 'pg_restore', ...options);
  await run('ignore', 'tar', '-xzf', pack, '-C', files, '--strip-components=1');

  // Every file that the database mentions must be there too.
  const restored = await connect(name);
  const keys = await mentioned(restored);
  const { rows } = await restored.query(
    'select (select count(*) from users)::int as users, (select count(*) from orders)::int as orders',
  );
  await restored.end();
  const present = new Set(readdirSync(files));
  const missing = keys.filter((file) => !present.has(file)).length;
  if (missing) throw new Error(`${missing} files are missing in it`);
  if (rows[0].users === 0) throw new Error('it has no users');
  goOn();
  good = true;
  console.log(
    `Backup ${backup} works: ${rows[0].users} users, ${rows[0].orders} orders, ${keys.length} files.`,
  );
  if (!checking) console.log(`Database: ${name}. Files: ${files}`);
} catch (problem) {
  console.error(
    `Backup ${backup} could not be restored: ${problem.message}. Your present data was not touched.`,
  );
  process.exitCode = 1;
}

// Half a restore would only be mistaken for a good one. Readable files go first, whatever happens.
rmSync(work, { recursive: true, force: true });
if (!good && made.files) rmSync(files, { recursive: true, force: true });
try {
  if (made.database && (checking || !good))
    await admin.query(`drop database if exists ${name} with (force)`);
} catch {
  console.error(`The unfinished database "${name}" could not be removed. Please remove it later.`);
}
process.exit();
