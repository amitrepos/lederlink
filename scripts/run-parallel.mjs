// Runs several npm scripts at once and prints the output of those that fail.
import { spawn } from 'node:child_process';

const results = await Promise.all(
  process.argv.slice(2).map(
    (name) =>
      new Promise((resolve) => {
        let output = '';
        const child = spawn('npm', ['run', '--silent', name], {
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        child.stdout.on('data', (data) => (output += data));
        child.stderr.on('data', (data) => (output += data));
        child.on('error', (error) => resolve({ name, code: 1, output: error.message }));
        child.on('close', (code) => resolve({ name, code: code ?? 1, output }));
      }),
  ),
);
for (const { name, code, output } of results) {
  console.log(`${code ? 'FAILED' : 'passed'}  ${name}`);
  if (code) console.log(output);
}
process.exit(results.some(({ code }) => code) ? 1 : 0);
