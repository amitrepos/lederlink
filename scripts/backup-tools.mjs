// What saving and restoring a backup have in common [C3].
import { spawn, spawnSync } from 'node:child_process';
import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from 'node:crypto';
import {
  closeSync,
  createReadStream,
  createWriteStream,
  openSync,
  readSync,
  statSync,
} from 'node:fs';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import pg from 'pg';

if (!process.env.DATABASE_URL) process.loadEnvFile('.env');
export const url = new URL(process.env.DATABASE_URL);
export const database = url.pathname.slice(1);
export const FOLDER = process.env.BACKUP_DIR || 'backups';
export const COMPLETE = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}$/;
export const key = process.env.BACKUP_KEY || undefined;

export const stop = (reason) => {
  console.error(reason);
  process.exit(1);
};
if (key && key.length < 32) stop('BACKUP_KEY needs at least 32 characters');

// Stopping it, for example with Ctrl-C, ends the present step. Then everything readable is removed.
const stopping = new AbortController();
const { signal } = stopping;
for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP'])
  process.on(name, () => stopping.abort(new Error('it was stopped')));
export const goOn = () => signal.throwIfAborted();

/** Runs a command. With `output` it returns a stream for what the command prints. */
function start(command, args, input, output) {
  const child = spawn(command, args, { stdio: [input, output, 'inherit'], signal });
  const ended = new Promise((done, fail) => {
    child.on('error', (problem) => fail(signal.aborted ? signal.reason : problem));
    child.on('close', done);
  });
  return { ended, output: child.stdout };
}
const check = (code, command, accept = [0]) => {
  goOn();
  if (!accept.includes(code)) throw new Error(`it stopped at: ${command}`);
};
export const run = async (input, command, ...args) =>
  check(await start(command, args, input, 'inherit').ended, command);

export async function connect(name) {
  const client = new pg.Client({ connectionString: new URL(`/${name}`, url).href });
  // Without this, a lost connection would end everything before the clean-up.
  client.on('error', () => {});
  await client.connect();
  return client;
}

/** Every stored file that the database mentions. */
export const mentioned = async (client) =>
  (
    await client.query(
      'select storage_name as key from files union all select stored_copy from imports',
    )
  ).rows.map(({ key }) => key);

const MARK = Buffer.from('LLB1');
const HEAD = MARK.length + 16 + 12;
const TAG = 16;

/**
 * Encrypts while saving, so nothing readable touches the disk. The label is the time and name of
 * the file. It is protected too, so an old file cannot pass for a new one.
 */
function sealing(label) {
  const [salt, start] = [randomBytes(16), randomBytes(12)];
  const cipher = createCipheriv('aes-256-gcm', scryptSync(key, salt, 32), start);
  cipher.setAAD(Buffer.from(label));
  let head = Buffer.concat([MARK, salt, start]);
  const withHead = (...parts) => {
    const all = Buffer.concat([head, ...parts]);
    head = Buffer.alloc(0);
    return all;
  };
  return new Transform({
    transform: (chunk, _, done) => done(null, withHead(cipher.update(chunk))),
    flush: (done) => done(null, withHead(cipher.final(), cipher.getAuthTag())),
  });
}

/** Saves what a command prints. `accept` says which exit codes are fine. */
export async function save(path, label, command, args, accept) {
  const { ended, output } = start(command, args, 'ignore', 'pipe');
  const file = createWriteStream(path, { flags: 'wx', mode: 0o600 });
  const steps = key ? [output, sealing(label), file] : [output, file];
  const [code] = await Promise.all([ended, pipeline(steps, { signal })]);
  check(code, command, accept);
}

/** Writes the readable content to a private file. Fails when even one letter was changed. */
export async function unseal(from, label, to) {
  const { size } = statSync(from);
  const [head, tag] = [Buffer.alloc(HEAD), Buffer.alloc(TAG)];
  const file = openSync(from);
  readSync(file, head, 0, HEAD, 0);
  readSync(file, tag, 0, TAG, Math.max(0, size - TAG));
  closeSync(file);
  if (size <= HEAD + TAG || !head.subarray(0, MARK.length).equals(MARK))
    throw new Error(`${label} is damaged`);
  const secret = scryptSync(key, head.subarray(4, 20), 32);
  const cipher = createDecipheriv('aes-256-gcm', secret, head.subarray(20, 32));
  cipher.setAAD(Buffer.from(label));
  cipher.setAuthTag(tag);
  const content = createReadStream(from, { start: HEAD, end: size - TAG - 1 });
  try {
    await pipeline(content, cipher, createWriteStream(to, { flags: 'wx', mode: 0o600 }), {
      signal,
    });
  } catch (problem) {
    goOn();
    if (problem.code) throw problem; // Such as a full disk, which says nothing about the key.
    throw new Error(`the key is wrong, or ${label} is damaged or from another backup`);
  }
}

/** The database runs in Docker. Its own tools always fit its version. */
export function databaseContainer() {
  // On the server the database has no open port, so its name comes from the settings there.
  if (process.env.DATABASE_CONTAINER) return process.env.DATABASE_CONTAINER;
  const filter = `publish=${url.port || 5432}`;
  const { stdout } = spawnSync('docker', ['ps', '-q', '--filter', filter], { encoding: 'utf8' });
  const found = stdout?.trim();
  if (!found) stop('The database is not running. Open Docker Desktop and run: npm run db:up');
  return found.split('\n')[0];
}
