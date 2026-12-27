// Protects the live database. Never changes the project: it generates into a temporary copy.
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { journalProblems } from './migration-journal.mjs';

const folder = 'db/migrations';
const journalFile = `${folder}/meta/_journal.json`;
const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
const fail = (message) => {
  console.error(message);
  process.exit(1);
};

const base = ['origin/main', 'main'].find(
  (name) => git('rev-parse', '-q', '--verify', name).status === 0,
);
if (base) {
  // A migration on main may have run on the live database, so it must not change.
  const changed = git(
    'diff',
    '--merge-base',
    '--name-only',
    '--diff-filter=MDR',
    '--no-renames',
    base,
    '--',
    `${folder}/*.sql`,
  );
  if (changed.status) fail(`Could not compare migrations with main:\n${changed.stderr}`);
  if (changed.stdout)
    fail(`These migrations are already in use. Add a new one instead:\n${changed.stdout}`);
}

const onMain = base ? git('show', `${base}:${journalFile}`) : { status: 1 };
const problems = journalProblems(
  JSON.parse(readFileSync(journalFile, 'utf8')).entries,
  onMain.status === 0 ? JSON.parse(onMain.stdout).entries : [],
);
if (problems.length) fail(problems.join('\n'));

const temp = mkdtempSync(join(tmpdir(), 'lederlink-migrations-'));
let output = '';
try {
  cpSync(folder, temp, { recursive: true });
  output = execFileSync(
    'node_modules/.bin/drizzle-kit',
    [
      'generate',
      '--dialect',
      'postgresql',
      '--casing',
      'snake_case',
      '--schema',
      './src/server/db/schema.ts',
      '--out',
      relative('.', temp),
    ],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 40_000 },
  );
} catch (error) {
  output = `${error.stdout ?? ''}${error.stderr ?? error.message}`;
} finally {
  rmSync(temp, { recursive: true, force: true });
}
// The tool can fail and still report success, so only its clear "nothing to do" counts.
if (!/No schema changes/i.test(output)) {
  fail(`The database design changed without a migration. Run: npm run db:generate\n${output}`);
}
