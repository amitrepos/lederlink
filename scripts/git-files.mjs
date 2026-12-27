import { execFileSync } from 'node:child_process';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1e8 });

/** All files git knows about, or would add. Ignored files are left out. */
export const projectFiles = () =>
  git('ls-files', '-z', '--cached', '--others', '--exclude-standard').split('\0').filter(Boolean);

/** Every version of every file in a range of commits, as { commit, file }. */
export const filesInCommits = (...range) =>
  git('rev-list', ...range)
    .split('\n')
    .filter(Boolean)
    .flatMap((commit) =>
      git(
        'diff-tree',
        '-r',
        '-m',
        '--root',
        '--no-commit-id',
        '--name-only',
        '-z',
        '--diff-filter=ACMR',
        commit,
      )
        .split('\0')
        .filter(Boolean)
        .map((file) => ({ commit, file })),
    );

export const stagedFiles = () =>
  git('diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR').split('\0').filter(Boolean);
