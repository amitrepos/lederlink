# Lederlink: tasks

Status: draft for approval. Date: 27 December 2026.
Built from [requirements](1-requirements.md) and [design](2-design.md).

A task is done when its tests pass, coverage is 100%, reviews have no critical findings and this list is updated.
You review the result at the end of each phase before the next one starts.

## Phase 0: foundation and pipeline
- [x] 0.1 Local git repository and ignore rules, checked before the first commit (P6)
- [x] 0.2 Next.js and TypeScript project, Postgres in Docker, one start command (C1)
- [x] 0.3 Settings with checks and `.env.example` (W6)
- [x] 0.4 Unit, integration and browser tests, with the 100% gate (Q1, Q2)
- [x] 0.5 Commit and push hooks, secret scan (Q5, P6)
- [x] 0.6 `CLAUDE.md`, `RULES.md`, Claude guard hooks (Q5)
- [x] 0.7 Reviewers: Daniel, Priya, Security, Aditya (Q3)
- [x] 0.8 GitHub workflows, written now and switched on and tested in phase 5 (Q3, Q4)
- [x] 0.9 Prove the gates: missing test, fake secret and failing test must each be blocked

**You check:** a deliberately bad change is stopped.

## Phase 1: public website
- [x] 1.1 Colours, fonts, header, menu, footer, English only, no tracking (W1, W4, W5, W8)
- [x] 1.2 Home page with five panels (W2)
- [x] 1.3 About, products, approach (W1, W7)
- [x] 1.4 Contact and legal pages from settings (W3, W6)
- [x] 1.5 Duty calculation (S3, S4, S5)
- [x] 1.6 Simulator page with sources, rates from the database (S1, S2, S6, S8)
- [x] 1.7 Phone, keyboard and accessibility tests (W5)

**You check:** the site on your laptop and phone.

## Phase 2: login and permissions
- [x] 2.1 Users, brands, suppliers, factories (P1)
- [x] 2.2 Login, logout, attempt limits (L2, L4)
- [x] 2.2a Before login goes live: allow only our own scripts to run (content security policy)
- [x] 2.3 Invitations, resets, disabling accounts, admin-only user management (A3, L1, L3, L5)
- [x] 2.4 Access list and order filter, with tests for all four user types (A1, A2, P1, P2, P4)
- [x] 2.5 Activity log (U5)

**You check:** log in as each user type and try to open someone else's order.

## Phase 3: orders and updates
- [x] 3.1 Stage editor per product type (O2, O3, O6)
- [x] 3.2 Create and edit orders, with their own stage copy (O1, O4)
- [x] 3.3 Dates and status (O5)
- [x] 3.4 Supplier update screen, phone first (U1)
- [x] 3.5 Check queue: verify or send back (U2, U3, U4)
- [x] 3.6 Brand dashboard (P1, P2, P3)
- [x] 3.6a Show orders page by page, so the list stays fast
- [x] 3.7 Duty rate editor (S7), including the dates now written in the simulator text

**You check:** a full order, from supplier update to brand view.

## Phase 4: files, import, export and reports
- [x] 4.1 Photo upload with hidden data removed (P5, U1)
- [x] 4.2 Reports and documents (R1, R2, R3)
- [x] 4.3 Import from Excel and CSV, with column matching and preview (I1, I3, I4, I5, I6)
- [x] 4.4 Pull from Google Sheets (I2)
- [x] 4.5 Export to Excel and CSV (E1)
- [x] 4.6 Brand status report and internal report (E2, E3)
- [x] 4.7 Email alerts, switched off (N1)
- [x] 4.8 Backup and tested restore (C3)
- [x] 4.9 Full security review and test quality run (P1, P2, P3, P4, P5, P6)

**You check:** a complete trial with sample data, including one import of a real brand file.

## Phase 5: GitHub and AWS
Each step needs your approval first.
- [ ] 5.1 Create the GitHub organisation (you), scan everything, first push
- [ ] 5.2 Switch on blocking rules, AI reviews, push protection and the approver list. Repeat 0.9 on GitHub, including a forced approval attempt
- [ ] 5.3 Open the AWS account (you), billing alerts first
- [ ] 5.4 Server, HTTPS, Parameter Store, backups, Postgres with `log_min_messages=fatal`. Run `backup:check` after every nightly backup and send an alert when it fails. Set `BACKUP_KEY` on a new server before restoring (C2, C3)
- [x] 5.4a Login protection before going live: delete old login attempts on a timer, scramble stored addresses with a secret key, count IPv6 addresses by network, keep personal data and password hashes out of error logs
- [x] 5.4b Automatic tests for backup and restore, and encrypted backups (C3)
- [x] 5.4c Web server settings: the 32 MB upload limit only for the portal, and a limit on uploads at the same time
- [x] 5.4d Small points from the reviews of pull requests 1 and 3: suppliers cannot open staff pages or import files (now tested), switched-off accounts get no emails (now tested), old orders stay editable, also by an import, larger touch areas in the portal bar, photo links say that they open a new tab, staff confirm that they checked a document for hidden names before sharing it, a public `SITE_URL` needs HTTPS, the server rehearsal runs on GitHub
- [ ] 5.4e Break the code for emails, reports and files on purpose too (mutation test). Measure first how long it takes on GitHub
- [ ] 5.4f A limit for uploads of one visitor in the portal
- [ ] 5.5 Staging, release, health check, rollback test
- [ ] 5.6 Finish the "before real customers" list in the requirements
- [ ] 5.7 Pilot with one brand and one supplier
