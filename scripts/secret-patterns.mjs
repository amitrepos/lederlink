// Catches what the standard scanner misses. Tested in tests/unit/safeguards.test.ts.
const PATTERNS = [
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['address with a password', /\b[a-z][a-z0-9+]*:\/\/[^\s:@/'"`]*:[^\s@/'"`$]+@/i],
  [
    'access key',
    /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,}|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9_-]{24,}|re_\w{20,}|AIza[\w-]{30,})/,
  ],
  // A name such as "password" or "api_key", then a value of 8 or more characters with a digit.
  // The value is in quotes or ends the line, as in .env files.
  [
    'password or key',
    /(password|passwd|secret|token|api_?key|sheets_key)["']?\s*[:=]\s*(?:(["'`])(?=[^\s"'`]*\d)[^\s"'`(){}$]{8,}\2|(?=[^\s"'`(){}$]*\d)[^\s"'`(){}$]{8,}$)/i,
  ],
];

export function findSecrets(text) {
  return text.split('\n').flatMap((line, index) =>
    PATTERNS.filter(([, pattern]) => pattern.test(line)).map(([kind]) => ({
      line: index + 1,
      kind,
    })),
  );
}
