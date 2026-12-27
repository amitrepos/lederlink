import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

// The strength OWASP recommends for Argon2id on a small server.
const MEMORY = 19_456;
const PASSES = 2;
const scramble = promisify(argon2);

const digest = (password: string, nonce: Buffer, memory: number, passes: number) =>
  scramble('argon2id', {
    message: password.normalize('NFKC'),
    nonce,
    memory,
    passes,
    parallelism: 1,
    tagLength: 32,
  });

export async function hashPassword(password: string): Promise<string> {
  const nonce = randomBytes(16);
  const hash = await digest(password, nonce, MEMORY, PASSES);
  return ['argon2id', MEMORY, PASSES, nonce.toString('base64'), hash.toString('base64')].join('$');
}

/** Takes the same time when there is no password, so nobody can find out which emails exist [L4]. */
export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  if (stored === null) {
    await digest(password, randomBytes(16), MEMORY, PASSES);
    return false;
  }
  const [, memory, passes, nonce, hash] = stored.split('$') as [
    string,
    string,
    string,
    string,
    string,
  ];
  const actual = await digest(
    password,
    Buffer.from(nonce, 'base64'),
    Number(memory),
    Number(passes),
  );
  return timingSafeEqual(actual, Buffer.from(hash, 'base64'));
}
