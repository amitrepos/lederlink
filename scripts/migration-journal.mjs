/**
 * Migrations run in order of their time stamp, and an older one is silently skipped on a
 * database that already has a newer one. So the list may only grow at the end.
 */
export function journalProblems(entries, onMain) {
  const problems = [];
  entries.forEach((entry, index) => {
    const before = entries[index - 1];
    if (before && entry.when <= before.when) {
      problems.push(
        `Migration ${entry.tag} is older than ${before.tag} and would be skipped. Delete it and run: npm run db:generate`,
      );
    }
  });
  onMain.forEach((entry, index) => {
    const here = entries[index];
    if (here && (here.tag !== entry.tag || here.when !== entry.when)) {
      problems.push(
        `Migration ${entry.tag} is already on main and must stay in place. Update your branch, then make your migration again`,
      );
    }
  });
  return problems;
}
