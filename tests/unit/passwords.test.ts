import * as crypto from 'node:crypto';
import { expect, it, vi } from 'vitest';
import { checkPassword, hashPassword } from '@/server/passwords';

vi.mock('node:crypto', async (original) => {
  const real = await original<typeof crypto>();
  return { ...real, argon2: vi.fn(real.argon2) };
});

it('does the same work for an unknown email, so the time reveals nothing [L4]', async () => {
  const stored = await hashPassword('right');
  const work = vi.mocked(crypto.argon2);
  const effort = async (hash: string | null) => {
    work.mockClear();
    await checkPassword('wrong', hash);
    return work.mock.calls.map(([kind, { memory, passes, parallelism }]) => [
      kind,
      memory,
      passes,
      parallelism,
    ]);
  };
  expect(await effort(stored)).toEqual([['argon2id', 19_456, 2, 1]]);
  expect(await effort(null)).toEqual(await effort(stored));
});
