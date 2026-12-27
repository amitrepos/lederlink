# Rules

Most of these are enforced automatically. A person must approve changes to this file.

## Always
1. Test every rule and every refusal. 100% coverage is the minimum, not the goal.
2. Get portal data only through the permission layer in `src/server`. The user's company comes from the login.
3. Keep business rules in `src/domain`, without database or screen code.
4. Read settings with `loadConfig()`. New settings also go into `.env.example`.
5. Change the database through a new migration that also works with the previous version of the site.
6. Record important actions in the activity log.
7. Use plain English in screens, errors and pull requests.
8. Mention requirement numbers, such as [P1], in tests.

## Never
1. Never put passwords, keys, real customer or supplier data, or unlicensed photos in the repository. It is public.
2. Never show a brand a factory name, an unverified update or another brand's data.
3. Never skip checks, hide code from coverage, skip tests or force a push.
4. Never change `main` directly, or edit a migration that is already on `main`.
5. Never delete orders or updates. Cancel them, so the history stays complete.
6. Never add a package when a few lines of code will do.
7. Never show duty rates as "checked" unless a person checked them against the source.
