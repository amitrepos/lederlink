import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { proxy } from '@/proxy';

const policyOf = () => {
  const response = proxy(new NextRequest('https://lederlink.example/'));
  const policy = response.headers.get('content-security-policy')!;
  // Next.js reads the code from the request, to put it on its own scripts.
  expect(response.headers.get('x-middleware-request-content-security-policy')).toBe(policy);
  return Object.fromEntries(
    policy.split('; ').map((rule) => [rule.split(' ')[0]!, rule.split(' ').slice(1).join(' ')]),
  );
};

it('allows only our own scripts, with a new code for each page', () => {
  const [one, two] = [policyOf(), policyOf()];
  expect(one['script-src']).toMatch(/^'self' 'nonce-[\w+/]{22}==' 'strict-dynamic'$/);
  expect(one['script-src']).not.toBe(two['script-src']);
  expect(one['style-src']).toMatch(/^'self' 'nonce-[\w+/]{22}=='$/);
  expect(one).toMatchObject({
    'default-src': "'self'",
    'object-src': "'none'",
    'base-uri': "'self'",
    'form-action': "'self'",
    'frame-ancestors': "'none'",
  });
});

it('is looser only while developing', () => {
  vi.stubEnv('NODE_ENV', 'development');
  expect(policyOf()['script-src']).toContain("'unsafe-eval'");
  expect(policyOf()['style-src']).toBe("'self' 'unsafe-inline'");
});
