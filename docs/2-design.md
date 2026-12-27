# Lederlink: technical design

Status: draft for approval. Date: 27 December 2026.
Implements [requirements](1-requirements.md). Numbers in brackets refer to them.

## 1. Overview

One application serves the public site and the portal, with one database. This is the simplest setup to run, test and pay for.

```
Browser  ->  Next.js app  ->  Postgres
                |
                +->  private file folder (photos, reports)
                +->  email service (off by default)
```

| Part | Local | AWS later |
|---|---|---|
| App | Next.js, TypeScript | Docker on one EC2 server |
| Database | Postgres in Docker | Postgres in Docker, same server |
| Files | Private local folder | Server disk, backed up |
| Settings and secrets | `.env` file, never committed | AWS Parameter Store |
| Email | Written to a log | Third-party service, if wanted |

## 2. Code structure

```
src/app/          pages and routes, kept thin
src/components/   screen parts
src/domain/       rules with no database: duty, dates, status
src/server/       login, permissions, database access, files, email
src/config.ts     reads and checks the environment file
db/migrations/    database changes, in order
tests/            unit, integration, browser
docs/             these documents
```

Business rules live in `src/domain`, separate from screens. They can then be tested fully and changed safely.

## 3. Settings [W6]

Settings are read when the server starts, not built into the pages. The app refuses to start if a required setting is missing, and names the missing one.

`SITE_URL`, `COMPANY_NAME`, `COMPANY_ADDRESS`, `CONTACT_EMAIL`, `CONTACT_WHATSAPP`, `DATABASE_URL`, `UPLOAD_DIR`, `SECRET_KEY` (only on a real server), `EMAIL_ENABLED`, `EMAIL_API_KEY`, `GOOGLE_SHEETS_KEY` (optional), `FIRST_ADMIN_EMAIL` (optional)

`.env.example` lists them all with placeholders.

## 4. Data

19 tables, described with a diagram and an example in the [database design](4-database.md).

| Group | Tables |
|---|---|
| Who | `brands`, `suppliers`, `factories`, `users` |
| Setup | `product_types`, `stage_templates` |
| Transactions | `orders`, `order_stages`, `updates`, `files` |
| Import | `imports`, `import_mappings` |
| History | `audit_log` |
| Login | `sessions`, `one_time_links`, `login_attempts` |
| Simulator | `sim_products`, `duty_rates`, `page_texts` |

**Stages [O2, O4].** Creating an order copies the current template into `order_stages`. Later template edits do not touch running orders.

**Status [O5].** Calculated from dates each time, never stored, so it cannot go out of date. An order is late by the delay of its last finished stage, or by how long the next stage is overdue, whichever is more. The remaining stages are expected that many days after their plan. A supplier sees sent-back updates first, above everything else.

**Updates [U2-U4].** `pending` becomes `verified` or `returned`. A corrected update is a new entry linked to the old one. Verifying and moving the order forward happen together, or not at all.

**Import [I1-I5].** Excel, CSV and Google Sheets are three ways in to one shared process:

```
Read file or sheet -> match columns -> check every row -> preview -> staff confirm -> save all or nothing
```

A row with the same brand, purchase order number and item as an existing order is shown as a change or duplicate, never added silently. Stage progress cannot be imported, so the check by staff is never bypassed.

**Google Sheets [I2].** Lederlink gets its own read-only Google access address. The brand shares its sheet with that address. The access key is stored like any other secret. No cost is expected at this volume.

**Export and reports [E1-E3].** They use the same permission layer as the screens, so an export cannot contain more than the user may see. Reports are print-friendly pages, which avoids a heavy PDF program on a small server.

## 5. Security

- Passwords are hashed with Argon2id, which is built into Node. Sessions are stored in Postgres, with secure, HTTP-only cookies. [L2]
- Login attempts are limited by account and by address. An unknown email gets the same answer in the same time as a wrong password. Attempts are deleted after 24 hours, checked every hour. Emails and addresses are stored scrambled with `SECRET_KEY`. All IPv6 addresses of one connection count as one. [L4]
- Database errors in the log of the site and of database changes contain no values, only the query and the reason. Postgres itself logs only fatal problems, on the real server too. [P6]
- The visitor's address is the last one in `X-Forwarded-For`, so the web server on AWS must set it itself. [L4]
- Only our own scripts run in the browser: each page has a one-time code that every script must carry.
- **One permission layer.** All portal data goes through functions that take the logged-in user and filter by role. Pages cannot query the database directly, and a lint rule enforces this. [P1]
- **Access list in one file.** The table in requirement A2 is one short file in the code. Every action checks it, and anything not listed is refused. Adding a user type later means adding one column there. [A1, A2]
- **Whose order it is comes from the login,** never from the web address or the form. Asking for someone else's order gives "not found", so it does not even reveal that the order exists. [P1]
- **Brand data has its own shape** that has no factory name field, so a page cannot show it by mistake. [P2]
- Verified text could still mention a factory. The check refuses a note with the exact factory or supplier name, and the screen reminds staff to look for other hints in notes and photos. [P2]
- Uploads: type and size are checked, images are re-encoded, and hidden data is removed. Files are served only after a permission check. [P5, R3]
- Imported files are untrusted: size and row limits apply, and formulas are never run. Exports neutralise text that Excel would run as a formula. [I1, E1]
- Standard protection against forged requests, script injection and unsafe headers.

## 6. Testing

| Layer | Tool | Covers |
|---|---|---|
| Unit | Vitest | Duty, dates, status, settings |
| Integration | Vitest with real Postgres | Login, permissions, orders, updates, files |
| Browser | Playwright | Main journeys, desktop and phone, accessibility |
| Test quality | Stryker | Breaks the code on purpose to see if tests notice |

- Unit and integration results are combined and must reach 100%. [Q1]
- Only generated files, type definitions and tool configuration are excluded. The list is short, written down and needs human approval to change.
- Each privacy rule P1 to P5 is tested for every role, including direct links to another customer's data.
- Stryker runs on `src/domain` and permissions, where a mistake costs most. It runs weekly and when those files change, because it is slow.

100% coverage shows that all code was run by tests, not that there are no bugs. The other layers are there for that reason.

## 7. Change process [Q3-Q5]

```
Request -> Claude writes tests and code
   -> before commit: branch, secrets, format, types, migration checks
   -> before push:   all tests, 100% coverage
   -> GitHub:        everything again, plus browser tests and AI review
   -> person approves, if sensitive
   -> merge -> staging -> health check -> live
```

**GitHub is the real gate.** Checks on a laptop can be skipped or not installed. A change cannot merge until the GitHub checks pass, and this applies to owners too.

| Reviewer | Looks at | Runs when |
|---|---|---|
| Daniel | Correctness and design | Every code change |
| Priya | Whether the tests would catch real mistakes | Every code change |
| Security | Login, permissions, data leaks | Sensitive files, new packages |
| Aditya | Clarity, phone use, accessibility | Screen changes |

Critical findings block. Smaller ones are comments.

**Choices**
- Nobody's changes skip review
- Reviews run on GitHub, so a sign-off cannot be written by hand. They use the rules from `main`, so a change cannot loosen its own review
- A person approves a sensitive change with the label `owner-approved`. GitHub does not let people approve their own pull request, so a normal approval would block a single owner's own changes. New commits need a new approval
- Claude guard hooks exit with code 2, which is the code that blocks

`CLAUDE.md` and `RULES.md` stay short and tell Claude to follow this process every time. Pull request summaries are in plain language for non-technical owners.

AI reviews on GitHub use a Claude subscription or API key, stored as a GitHub secret. Changes from outside contributors do not get access to it, so an owner must review those.

## 8. Repository

- A free GitHub organisation, with the developer and the business owner both as owners. Only they get push rights, because anyone who can push could reach the Claude key or fake an approval. Others contribute from their own copy.
- Public while experimenting, private before real customers. The private version needs a paid plan to keep the blocking rules.
- Kept out by ignore rules: `.env`, uploads, the WhatsApp image. The mock's images are left out too. The photos of the website are included, because the owner confirmed their rights. Without a photo, the site shows a placeholder.
- Any image must first be listed in `IMAGE_SOURCES.md` with its licence. Spreadsheets, documents and PDFs are refused, except made-up test files.
- A secret scan runs before each commit and again on GitHub.

## 9. Hosting later [C2, C3]

- One small EC2 server in Frankfurt runs the app, Postgres and a web server with HTTPS.
- GitHub builds the app, because a small server has too little memory for builds.
- Staging runs on the same server with its own database, if memory allows. Otherwise it is started only when needed.
- A failed health check after release restores the previous version. Database changes must work with the previous version too.
- Nightly backups go to private storage outside the server. Expected cost is close to zero, to be confirmed before setup.
- The AWS account is opened only when we are ready, because the free period starts then.

## 10. Risks

| Risk | Response |
|---|---|
| One server fails | Accepted for trial runs. Restore from backup |
| Free plan ends after six months or when credits run out | Billing alerts, decision one month before |
| Deck photos have no confirmed licence | Kept out of the public repository, resolved before launch |
| Duty rates change | Check date shown, admin can edit |
| Strict checks slow small changes | Fast checks on commit, slow ones on GitHub |
