// Saves the database and all uploaded files in backups/<time>: npm run backup [C3]
// With BACKUP_KEY in the settings it is encrypted. Keep that key somewhere else too.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import {
  COMPLETE,
  connect,
  database,
  databaseContainer,
  FOLDER,
  key,
  mentioned,
  save,
  stop,
  url,
} from './backup-tools.mjs';

const KEEP_DAYS = 14;
const KEEP_AT_LEAST = 3;
const DAY = 86_400_000;
const timeName = (time) => new Date(time).toISOString().slice(0, 19).replaceAll(':', '-');

// A missing address counts as a real server, so a forgotten setting never gives a readable backup.
const site = new URL(process.env.SITE_URL || 'https://unknown.example').hostname;
if (!key && !['localhost', '127.0.0.1'].includes(site))
  stop('On a real server a backup must be encrypted: set BACKUP_KEY');
const container = databaseContainer();
const uploads = resolve(process.env.UPLOAD_DIR);

mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
// Old ones first, so a full disk does not block every following backup. Only backups made by this
// script are removed. The newest always stay: after a long break they may be the only good ones.
const finished = readdirSync(FOLDER)
  .filter((entry) => COMPLETE.test(entry))
  .sort();
for (const entry of finished.slice(0, -KEEP_AT_LEAST))
  if (entry < timeName(Date.now() - KEEP_DAYS * DAY))
    rmSync(join(FOLDER, entry), { recursive: true });
// Left behind by a power cut.
for (const entry of readdirSync(FOLDER)) {
  const [time, ending] = entry.split('.');
  if (ending === 'unfinished' && COMPLETE.test(time) && time < timeName(Date.now() - DAY))
    rmSync(join(FOLDER, entry), { recursive: true });
}

const name = timeName(Date.now());
// Unfinished backups have another name, so they are never mistaken for a good one.
const folder = join(FOLDER, `${name}.unfinished`);
mkdirSync(folder, { mode: 0o700 });
const saveAs = (file, ...rest) =>
  save(join(folder, key ? `${file}.enc` : file), `${name}/${file}`, ...rest);

try {
  if (!existsSync(uploads)) {
    const client = await connect(database);
    const files = await mentioned(client).finally(() => client.end());
    if (files.length) throw new Error(`the folder in UPLOAD_DIR does not exist: ${uploads}`);
    mkdirSync(uploads, { recursive: true, mode: 0o700 });
  }
  // The database first. Files are only ever added, so none that it mentions can be missing.
  const dump = ['exec', container, 'pg_dump', '--format=custom', '-U', url.username, database];
  await saveAs('database.dump', 'docker', dump);

  // The tar on Linux ends with 1 when a photo arrives meanwhile. That is fine, see above.
  const isLinuxTar = spawnSync('tar', ['--version'], { encoding: 'utf8' }).stdout.includes('GNU');
  const pack = ['-czf', '-', '-C', dirname(uploads), basename(uploads)];
  await saveAs('files.tgz', 'tar', pack, isLinuxTar ? [0, 1] : [0]);
  renameSync(folder, join(FOLDER, name));
} catch (problem) {
  rmSync(folder, { recursive: true, force: true });
  stop(`The backup failed: ${problem.message}. Earlier backups are still there.`);
}
console.log(`Saved ${join(FOLDER, name)}${key ? ', encrypted' : ''}`);
process.exit();
