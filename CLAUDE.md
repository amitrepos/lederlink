# Lederlink

Website and order portal for a leather sourcing agency. The owners are not technical: they ask for changes in plain words, and you handle the process below **every time, without being asked**.

## Read first
- `docs/1-requirements.md`: what we build, with numbered rules
- `docs/2-design.md` and `docs/4-database.md`: how
- `docs/3-tasks.md`: what is done and what comes next
- `RULES.md`: must and must not

## Process for every change
1. **Understand.** Say in plain words what will change. Ask only if it is really unclear.
2. **Write it down.** New behaviour gets a requirement number, a design note if needed, and a task.
3. **Branch.** `git switch main`, update it, then `git switch -c short-name`.
4. **Test first.** Write the failing test, then the code. Coverage stays at 100%.
5. **Check.** `npm run check`, `npm test`, and `npm run test:e2e` when a screen changed.
6. **Review.** Run the `daniel` and `priya` agents on every code change, `security` for sensitive files and `aditya` for screens. Fix critical findings and run them again. To see who is needed: `git diff -z --name-only main... | node scripts/change-areas.mjs`
7. **Show it.** Tell the owner what changed and how to look at it. Commit, push or open a pull request only when they agree.
8. **Pull request.** Explain it for a non-technical reader: what changes for users, what was tested, any risk.

If a check fails, fix the cause. Never weaken, skip or go around a check. If a check itself is wrong, explain why and ask.

## Commands
| Command | Does |
|---|---|
| `npm run local` | Starts everything at http://localhost:3000 |
| `npm run check` | Format, code style, types, project rules, migrations |
| `npm test` | Unit and integration tests with coverage |
| `npm run test:e2e` | Browser tests, desktop and phone |
| `npm run test:mutation` | Breaks the code on purpose to test the tests |
| `npm run test:gates` | Proves that bad changes are blocked |
| `npm run db:generate` | Makes a migration after a database design change |

Docker Desktop must be running. Next.js changes often: its current guide is in `node_modules/next/dist/docs/`.
