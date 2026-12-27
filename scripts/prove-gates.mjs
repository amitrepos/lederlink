// Task 0.9: proves that bad changes are stopped. Each case runs in its own throwaway copy.
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import pg from 'pg';
import { projectFiles } from './git-files.mjs';

const root = mkdtempSync(join(tmpdir(), 'lederlink-gates-'));
const files = projectFiles().filter((file) => existsSync(file));
// Built from parts, so this file itself does not look like it holds a key.
const fakeKey = ['ghp', 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'].join('_');
// Only the standard scanner knows this one, and only ours knows the one above, so both are proven.
const fakeAwsKey = ['AWS_SECRET', 'ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYzzzzzzzKEY'].join('_');
const write = (path, text) => (dir) => {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), text);
};
const append = (path, text) => (dir) => appendFileSync(join(dir, path), text);

const together =
  (...changes) =>
  (dir) =>
    changes.forEach((change) => change(dir));

// The commit checks report every problem at once, so one bad commit can prove many of them.
const cases = [
  {
    name: 'a good change with a test',
    change: together(
      write('src/domain/ok.ts', 'export const add = (a: number, b: number) => a + b;\n'),
      write(
        'tests/unit/ok.test.ts',
        "import { expect, it } from 'vitest';\nimport { add } from '@/domain/ok';\n\nit('adds', () => expect(add(1, 2)).toBe(3));\n",
      ),
    ),
  },
  {
    name: 'code without a test',
    change: write(
      'src/domain/untested.ts',
      'export const add = (a: number, b: number) => a + b;\n',
    ),
    blockedAt: 'push',
    reasons: { 'coverage below 100%': /does not meet global threshold \(100%\)/ },
  },
  {
    name: 'a failing test',
    change: write(
      'tests/unit/bad.test.ts',
      "import { expect, it } from 'vitest';\n\nit('fails', () => expect(1).toBe(2));\n",
    ),
    blockedAt: 'push',
    reasons: { 'failed test': /1 failed/ },
  },
  {
    name: 'a key in the code',
    change: together(
      write('src/domain/key.ts', `export const key = '${fakeKey}';\n`),
      write('docs/aws.md', `${fakeAwsKey}\n`),
    ),
    blockedAt: 'commit',
    reasons: {
      'key found': /password or key was found[\s\S]*key\.ts:1: access key/,
      'key found by the standard scanner': /aws\.md[\s\S]*AWSSecretAccessKey/,
    },
  },
  {
    name: 'a key in an earlier commit, deleted later',
    earlier: write('src/domain/key.ts', `export const key = '${fakeKey}';\n`),
    change: (dir) => rmSync(join(dir, 'src/domain/key.ts')),
    blockedAt: 'push',
    reasons: { 'key in the history': /password or key was found[\s\S]*key\.ts:1: access key/ },
  },
  {
    name: 'a commit full of broken rules',
    force: ['.env', 'uploads/file', 'backups/file', 'restored-x/file'],
    change: together(
      write('.env', 'COMPANY_NAME=x\n'),
      write('uploads/file', 'x'),
      write('backups/file', 'x'),
      write('restored-x/file', 'x'),
      write('public/bag.jpg', 'x'),
      write('orders.xlsx', 'x'),
      write(
        'src/app/orders/actions.ts',
        "import { connect } from '@/server/db/client';\n\nexport const y = connect;\n",
      ),
      write('src/app/old/page.jsx', 'export default () => null;\n'),
      write(
        'tests/unit/skip.test.ts',
        "import { it } from 'vitest';\n\nit.skip('later', () => {});\n",
      ),
      write('src/domain/hidden.ts', '/* v8 ignore next */\nexport const x = 1;\n'),
      write('src/domain/type.ts', "export const x: number = 'text';\n"),
      write(
        'src/components/direct.tsx',
        "import { connect } from '@/server/db/client';\n\nexport const x = connect;\n",
      ),
      append(
        'src/server/db/schema.ts',
        "\nexport const extra = pgTable('extra', { id: integer().primaryKey() });\n",
      ),
    ),
    blockedAt: 'commit',
    reasons: {
      'private .env file': /\.env: private file/,
      'uploaded file': /uploads\/file: private file/,
      backup: /backups\/file: private file/,
      'restored backup': /restored-x\/file: private file/,
      'photo without a licence': /bag\.jpg: add its source and licence/,
      'possible customer data': /orders\.xlsx: may hold customer data/,
      'file type the checks do not cover': /page\.jsx: use \.ts or \.tsx/,
      'skipped test': /skip\.test\.ts:3: a test is skipped/,
      'code hidden from coverage': /hidden\.ts:1: hides code/,
      'type error': /type\.ts.*error TS2322/,
      'screen reading the database directly':
        /direct\.tsx[\s\S]*?Screens must not read the database/,
      'page action reading the database directly':
        /actions\.ts\s[\s\S]*?Screens must not read the database/,
      'database change without a migration': /without a migration/,
    },
  },
  {
    name: 'a renamed column without a migration',
    change: (dir) => {
      const path = join(dir, 'src/server/db/schema.ts');
      writeFileSync(path, readFileSync(path, 'utf8').replace('name: text()', 'title: text()'));
    },
    blockedAt: 'commit',
    reasons: { 'rename noticed': /changed without a migration/ },
  },
  {
    name: 'an edited old migration',
    change: append(
      files.find((file) => file.endsWith('.sql')),
      '\n-- edited\n',
    ),
    blockedAt: 'commit',
    reasons: { 'migration in use': /already in use/ },
  },
  {
    name: 'a commit straight to main',
    branch: 'main',
    change: write('docs/note.md', 'x\n'),
    blockedAt: 'commit',
    reasons: { 'main is protected': /go through a branch/ },
  },
];

const git = (cwd, env, ...args) =>
  new Promise((done) => {
    let output = '';
    const child = spawn('git', args, { cwd, env });
    child.stdout.on('data', (data) => (output += data));
    child.stderr.on('data', (data) => (output += data));
    child.on('close', (code) => done({ code, output }));
  });

async function run(test, index) {
  const dir = join(root, `case-${index}`);
  const env = {
    ...process.env,
    TEST_DATABASE_URL: `postgres://lederlink@127.0.0.1:5433/lederlink_gate_${index}_test`,
    GIT_AUTHOR_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'test@test.example',
    GIT_COMMITTER_NAME: 'Test',
    GIT_COMMITTER_EMAIL: 'test@test.example',
  };
  for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE']) delete env[key];
  for (const file of files) cpSync(file, join(dir, file));
  symlinkSync(resolve('node_modules'), join(dir, 'node_modules'));
  appendFileSync(join(dir, '.gitignore'), '\nnode_modules\n');
  const step = (...args) => git(dir, env, ...args);

  await step('init', '-q', '-b', 'main');
  await step('add', '-A');
  await step('commit', '-qm', 'Start');
  await step('init', '-q', '--bare', `${dir}.git`);
  await step('remote', 'add', 'origin', `${dir}.git`);
  await step('push', '-q', 'origin', 'main');
  await step('config', 'core.hooksPath', '.githooks');
  if (test.branch !== 'main') await step('switch', '-qc', 'topic');

  if (test.earlier) {
    test.earlier(dir);
    await step('add', '-A');
    await step('-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'Hidden');
  }
  test.change(dir);
  await step('add', '-A');
  if (test.force) await step('add', '-f', ...test.force);
  let stage = 'commit';
  let result = await step('commit', '-m', 'Change');
  if (!result.code) {
    stage = 'push';
    result = await step('push', 'origin', 'HEAD');
  }
  const stopped = result.code ? stage : undefined;
  const missing = Object.entries(test.reasons ?? {}).filter(
    ([, reason]) => !reason.test(result.output),
  );
  const ok = stopped === test.blockedAt && !missing.length;
  console.log(
    `${ok ? 'proved' : 'NOT PROVED'}  ${test.name}: ${test.blockedAt ? `blocked at ${test.blockedAt}` : 'accepted'}`,
  );
  for (const name of Object.keys(test.reasons ?? {})) if (ok) console.log(`          - ${name}`);
  if (!ok) {
    console.log(
      `  instead: ${stopped ? `blocked at ${stopped}` : 'accepted'}. Not reported: ${missing.map(([name]) => name).join(', ')}`,
    );
    console.log(result.output.slice(-3000));
  }
  return ok;
}

const results = [];
try {
  const queue = cases.map((test, index) => () => run(test, index));
  await Promise.all(
    // More at once overloads a normal computer, and then good changes fail too.
    Array.from({ length: 2 }, async () => {
      for (let next = queue.shift(); next; next = queue.shift()) results.push(await next());
    }),
  );
} finally {
  rmSync(root, { recursive: true, force: true });
  const client = new pg.Client({
    connectionString: 'postgres://lederlink@127.0.0.1:5433/postgres',
  });
  await client.connect();
  for (const index of cases.keys())
    await client.query(`drop database if exists lederlink_gate_${index}_test with (force)`);
  await client.end();
}
console.log(`${results.filter(Boolean).length} of ${cases.length} proved`);
process.exit(results.length === cases.length && results.every(Boolean) ? 0 : 1);
