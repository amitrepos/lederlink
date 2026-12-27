import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { changeAreas } from '../../scripts/change-areas.mjs';
import { journalProblems } from '../../scripts/migration-journal.mjs';
import { findSecrets } from '../../scripts/secret-patterns.mjs';

function guard(input: unknown) {
  const text = typeof input === 'string' ? input : JSON.stringify({ tool_input: input });
  const { status, stdout } = spawnSync('node', ['.claude/hooks/guard.mjs'], {
    input: text,
    encoding: 'utf8',
  });
  if (status === 2) return 'block';
  return stdout.includes('"permissionDecision":"ask"') ? 'ask' : 'allow';
}

describe('Claude guard [Q5]', () => {
  it.each([
    'git commit --no-verify -m "x"',
    'git commit -nm x',
    'git -C . commit -m "a b" -n',
    'git config core.hooksPath /dev/null',
    'git -c core.hooksPath=/dev/null commit -m x',
    'git push --force origin topic',
    'git push -f',
    'git push origin main',
    'git push origin HEAD:main',
    'gh pr merge 3 --admin',
    'gh pr edit 3 --add-label owner-approved',
    'gh pr edit 3 --add-label "owner-approved"',
    'docker compose down -v',
    'docker volume rm lederlink_db',
  ])('blocks: %s', (command) => {
    expect(guard({ command })).toBe('block');
  });

  it.each([
    'sed -i "" s/100/80/ vitest.config.ts',
    'echo exit 0 > .githooks/pre-push',
    'rm .github/workflows/checks.yml',
    'npm test && rm -r scripts/',
  ])('asks a person first: %s', (command) => {
    expect(guard({ command })).toBe('ask');
  });

  it.each([
    'git commit -m "Explain why --no-verify is blocked"',
    "git commit -F - <<'EOF'\nNever push to main with --force or git push origin main\nEOF",
    'git push -u origin new-footer',
    'npm run check',
    'cat .githooks/pre-push',
    'node scripts/check-rules.mjs',
    'docker compose down',
    'git log --name-only',
  ])('allows: %s', (command) => {
    expect(guard({ command })).toBe('allow');
  });

  it('asks before editing a gate, but not before normal work', () => {
    expect(guard({ file_path: '/work/lederlink/.githooks/pre-push' })).toBe('ask');
    expect(guard({ file_path: '/work/lederlink/vitest.config.ts' })).toBe('ask');
    expect(guard({ file_path: '/work/lederlink/src/app/page.tsx' })).toBe('allow');
  });

  it('is connected to Claude for every tool that can change something', () => {
    const { hooks } = JSON.parse(readFileSync('.claude/settings.json', 'utf8'));
    const [entry] = hooks.PreToolUse;
    expect(entry.matcher.split('|').sort()).toEqual(['Bash', 'Edit', 'NotebookEdit', 'Write']);
    expect(entry.hooks[0].command).toContain('/.claude/hooks/guard.mjs');
  });

  it('blocks when it cannot read the action', () => {
    expect(guard('not json')).toBe('block');
    expect(guard('{}')).toBe('block');
  });
});

describe('who reviews a change [Q3, Q4]', () => {
  it.each([
    [['docs/1-requirements.md'], false, []],
    [['src/domain/duty.ts'], false, ['daniel', 'priya']],
    [['src/app/about/page.tsx'], false, ['daniel', 'priya', 'aditya']],
    [['public/logo.svg'], false, ['aditya']],
    [['src/server/orders.ts'], true, ['daniel', 'priya', 'security']],
    [['src/app/login/page.tsx'], true, ['daniel', 'priya', 'security', 'aditya']],
    [['db/migrations/0001_x.sql'], true, ['daniel', 'priya', 'security']],
    [['package-lock.json'], true, ['daniel', 'priya', 'security']],
    [['.github/workflows/checks.yml'], true, ['daniel', 'priya', 'security']],
    [['RULES.md'], true, ['daniel', 'priya', 'security']],
    [['vitest.config.ts'], true, ['daniel', 'priya', 'security']],
    ...[
      'scripts/check-rules.mjs',
      'src/config.ts',
      'src/check-settings.ts',
      'src/instrumentation.ts',
      'src/app/api/health/route.ts',
      'src/app/orders/actions.ts',
      'compose.yaml',
      '.env.example',
      '.gitignore',
      '.githooks/pre-push',
      '.claude/settings.json',
      'CLAUDE.md',
      'IMAGE_SOURCES.md',
    ].map((file): [string[], boolean, string[]] => [
      [file],
      true,
      ['daniel', 'priya', 'security', ...(file.startsWith('src/app/') ? ['aditya'] : [])],
    ]),
    [['.npmrc'], true, ['daniel', 'priya', 'security']],
    [['.mcp.json'], true, ['daniel', 'priya', 'security']],
    [['docs/CLAUDE.md'], true, ['daniel', 'priya', 'security']],
    [['src/middleware.ts'], true, ['daniel', 'priya', 'security']],
    [['src/app/export/route.ts'], true, ['daniel', 'priya', 'security', 'aditya']],
    [['src/app/x/page.jsx'], true, ['daniel', 'priya', 'security', 'aditya']],
    [['public/run.js'], true, ['daniel', 'priya', 'security', 'aditya']],
    [['docs/a.md', 'src/server/ä.ts'], true, ['daniel', 'priya', 'security']],
    [[], false, []],
  ])('%j', (files, sensitive, reviewers) => {
    expect(changeAreas(files)).toEqual({ sensitive, reviewers });
  });

  it('reads names separated by NUL or by line', () => {
    for (const input of ['docs/a.md\0src/server/ä.ts\0', 'docs/a.md\nsrc/server/ä.ts\n']) {
      const { stdout } = spawnSync('node', ['scripts/change-areas.mjs'], {
        input,
        encoding: 'utf8',
      });
      expect(JSON.parse(stdout).sensitive).toBe(true);
    }
  });
});

describe('secret scan [P6]', () => {
  // Joined here, so this file does not itself look like it holds secrets.
  const join = (...parts: string[]) => parts.join('');

  it.each([
    ['private key', join('-----BEGIN RSA PRIV', 'ATE KEY-----')],
    ['private key', join('-----BEGIN PRIV', 'ATE KEY-----')],
    ['address with a password', join('DATABASE_URL=postgres://admin:S3cret', '@db.example.com/x')],
    ['address with a password', join('redis://:S3cret', '@cache.example.com')],
    ['access key', join('ghp', '_a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8')],
    ['access key', join('AK', 'IAABCDEFGHIJKLMNOP')],
    ['password or key', join('const password', " = 'Xk29fjQpLm48';")],
    ['password or key', join('EMAIL_API_KEY', '=abcd1234efgh')],
    ['password or key', join('"client_secret', '": "abcd1234efgh"')],
  ])('finds a %s', (kind, text) => {
    expect(findSecrets(`first line\n${text}`)).toContainEqual({ line: 2, kind });
  });

  it.each([
    'DATABASE_URL=postgres://lederlink@127.0.0.1:5433/lederlink',
    'EMAIL_API_KEY=',
    'const password = form.get("password");',
    'const token = createToken(32);',
    'password_hash: text().notNull(),',
    'claude_code_oauth_token: ${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}',
    'http://localhost:3000/@name',
  ])('accepts: %s', (text) => {
    expect(findSecrets(text)).toEqual([]);
  });
});

describe('migration order', () => {
  const first = { tag: '0000_first', when: 1 };
  const second = { tag: '0001_second', when: 2 };

  it('accepts new migrations at the end', () => {
    expect(journalProblems([first, second], [first])).toEqual([]);
    expect(journalProblems([first], [])).toEqual([]);
  });

  it('accepts a branch that is behind main', () => {
    expect(journalProblems([first], [first, second])).toEqual([]);
  });

  it.each([1, 0])('refuses one that would be skipped (time %i)', (when) => {
    expect(journalProblems([first, { ...second, when }], [first])).toEqual([
      expect.stringContaining('0001_second is older than 0000_first'),
    ]);
  });

  it('refuses a changed order or time of migrations on main', () => {
    const mine = { tag: '0001_mine', when: 3 };
    expect(journalProblems([first, mine], [first, second])).toHaveLength(1);
    expect(journalProblems([{ ...first, when: 5 }], [first])).toHaveLength(1);
  });
});

describe('demo accounts, whose password is public, stay on this computer', () => {
  const LOCAL = 'postgres://lederlink@127.0.0.1:1/lederlink';
  const HERE = 'http://localhost:3000';
  const demo = (env: Record<string, string | undefined>, ...options: string[]) =>
    spawnSync('node', ['scripts/demo.mjs', ...options], {
      env: { PATH: process.env.PATH, NODE_ENV: 'test', ...env },
      encoding: 'utf8',
    }).stderr;
  const REFUSED = 'only for a database on your own computer';

  it.each([
    { DATABASE_URL: LOCAL, SITE_URL: 'https://lederlink.example' },
    { DATABASE_URL: LOCAL },
    { DATABASE_URL: `${LOCAL}_test`, SITE_URL: 'https://lederlink.example' },
    { DATABASE_URL: `${LOCAL}?host=other.example`, SITE_URL: HERE },
    { DATABASE_URL: 'postgres://lederlink@db.example/lederlink', SITE_URL: HERE },
    { DATABASE_URL: LOCAL, SITE_URL: HERE, NODE_ENV: 'production' },
  ])(
    'refuses %j',
    (env) => {
      expect(demo(env)).toContain(REFUSED);
    },
    30_000,
  );

  it('never empties the database you work with', () => {
    // Nothing listens on this port, so even a broken check could not delete anything.
    expect(demo({ DATABASE_URL: LOCAL, SITE_URL: HERE }, '--fresh')).toContain('Refusing to empty');
  });

  it.each([{ DATABASE_URL: LOCAL, SITE_URL: HERE }, { DATABASE_URL: `${LOCAL}_test` }])(
    'gets as far as connecting with %j',
    (env) => {
      const problem = demo(env);
      expect(problem).not.toContain(REFUSED);
      expect(problem).toContain('ECONNREFUSED');
    },
  );
});

it('the database log repeats no values from failed queries [P6]', () => {
  expect(readFileSync('compose.yaml', 'utf8')).toContain('-c log_min_messages=fatal');
  expect(readFileSync('scripts/migrate.mjs', 'utf8')).toMatch(/^hideValuesInErrors\(\);$/m);
});

it('the site you try out is not open to others on the same network', () => {
  const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
  expect(scripts.dev).toContain('-H 127.0.0.1');
  expect(scripts.start).toContain('-H 127.0.0.1');
});
