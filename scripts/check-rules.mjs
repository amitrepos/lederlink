// Project rules that no standard tool checks. See RULES.md.
import { existsSync, readFileSync } from 'node:fs';
import { projectFiles } from './git-files.mjs';

const problems = [];
const files = projectFiles().filter((file) => existsSync(file));
const sources = existsSync('IMAGE_SOURCES.md') ? readFileSync('IMAGE_SOURCES.md', 'utf8') : '';

for (const file of files) {
  // Private files must never be published, even if someone forces git to add them [P6].
  if (
    /(^|\/)\.env(?!\.example$)/.test(file) ||
    /^(uploads|backups|restored-[^/]*|mock\/img|import-samples)\//.test(file)
  ) {
    problems.push(`${file}: private file, must not be in the repository`);
  }
  if (
    /\.(xlsx?|csv|docx?|pdf|sql\.gz|tgz|dump)$/i.test(file) &&
    !file.startsWith('tests/fixtures/')
  ) {
    problems.push(`${file}: may hold customer data. Made-up test files belong in tests/fixtures`);
  }
  if (/\.(jpe?g|png|webp|avif|gif|heic|tiff?)$/i.test(file) && !sources.includes(`\`${file}\``)) {
    problems.push(`${file}: add its source and licence to IMAGE_SOURCES.md first`);
  }
  if (/^src\/.*\.(js|jsx|mjs|cjs|mts|cts)$/.test(file)) {
    problems.push(`${file}: use .ts or .tsx, because the checks do not cover other types`);
  }
  if (!/^(src|tests)\/.*\.(ts|tsx)$/.test(file)) continue;

  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, index) => {
      const at = `${file}:${index + 1}`;
      if (/(v8|c8|istanbul)\s+ignore/.test(line))
        problems.push(`${at}: hides code from the coverage check`);
      if (/eslint-disable|@ts-ignore|@ts-nocheck/.test(line))
        problems.push(`${at}: switches off a check`);
      if (
        /\.(only|skip|todo|fixme|fails|skipIf|runIf)\b\s*[(`.]|\b(skip|only|todo|fails)\s*:\s*true/.test(
          line,
        )
      )
        problems.push(`${at}: a test is skipped`);
      if (/NEXT_PUBLIC_/.test(line))
        problems.push(`${at}: bakes a setting into the page. Use loadConfig()`);
      if (/dangerouslySetInnerHTML/.test(line))
        problems.push(`${at}: can let harmful code into a page`);
    });
}

if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
