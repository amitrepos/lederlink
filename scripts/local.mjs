// One command to run everything on this computer: npm run local
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync } from 'node:fs';

const run = (command, ...args) => {
  const { status } = spawnSync(command, args, { stdio: 'inherit' });
  if (status) process.exit(status);
};

if (spawnSync('docker', ['info'], { stdio: 'ignore' }).status !== 0) {
  console.error(
    'Docker is not running. Open Docker Desktop, wait until it is ready and try again.',
  );
  process.exit(1);
}
if (!existsSync('.env')) {
  copyFileSync('.env.example', '.env');
  console.log('Created .env with placeholder settings.');
}
run('docker', 'compose', 'up', '-d', '--wait');
run('npm', 'run', '--silent', 'db:migrate');
run('npm', 'run', 'dev');
