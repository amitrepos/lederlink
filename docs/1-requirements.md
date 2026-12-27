# Lederlink: requirements

Status: draft for approval. Date: 27 December 2026.
Read next: [design](2-design.md), then [tasks](3-tasks.md).

Each requirement has a number. Tasks and tests refer to these numbers, so we can check that everything agreed was built and tested.

## 1. Purpose

Lederlink helps small European brands source leather products from India and wider Asia. It needs:

1. A **public website** that explains the service. The first customers come through personal contacts, so the site mainly has to build trust.
2. **Lederlink Connect**, a portal where suppliers report order progress, Lederlink staff check it, and brands see the checked status.

The approved mock in `mock/` is the reference for layout and wording.

## 2. Users

| User | Needs to |
|---|---|
| Visitor | Understand the service, compare landed costs, get in touch |
| Brand | See the true status of its own orders |
| Supplier | Report progress quickly from a phone |
| Lederlink operations | Run daily work: orders, checking updates, reports |
| Lederlink admin | Everything, including users, stages and duty rates |

## 3. Public website

- **W1** Pages: home, about, products, approach, sourcing economics, contact, legal pages.
- **W2** The home page has five full-screen panels that change on scroll, swipe, arrow keys and buttons: Product development, Strategic sourcing, Sourcing traceability, Production excellence, Responsible sourcing.
- **W3** Contact is by email and WhatsApp. No contact form in the first version.
- **W4** English only.
- **W5** Works on phones and desktops, by keyboard, and with reduced motion switched on.
- **W6** Domain, company details, email and WhatsApp come from the environment file. A change needs a restart, not a code change.
- **W7** Text says "more than 20 years of experience in material sourcing". Testimonials come later.
- **W8** No tracking or advertising cookies, so no cookie banner is planned (confirm in the legal review).

## 4. Sourcing economics simulator

- **S1** Compares landed cost for India, China, Vietnam, Bangladesh and Pakistan.
- **S2** Products: leather shoes, handbag, wallet and jacket.
- **S3** Landed cost = production + freight and insurance + duty. Duty is charged on production plus freight and insurance.
- **S4** Production cost can be the same everywhere or entered per country.
- **S5** Switches between today's duty and duty with the EU-India agreement.
- **S6** Each rate shows its reason, source link and the date it was checked.
- **S7** Admins can edit rates, sources and check dates. A changed rate is never shown as "checked" until an admin records a new check. Admins can also edit the text about the EU-India agreement.
- **S8** The page says what is left out: import VAT, customs handling and anti-dumping measures.

## 5. Portal

### Login
- **L1** Admins create accounts. There is no open sign-up.
- **L2** Login uses email and password, owned by us and stored in our database.
- **L3** Invitations and password resets use one-time links that expire. While email is off, the admin copies the link and sends it personally. An invitation is valid for 7 days, a reset for 24 hours. A new link cancels the earlier one.
- **L4** Repeated failed logins are blocked for 15 minutes: after 5 failures for one account from one address, 30 from one address, or 50 for one account.
- **L5** An admin can disable an account, which ends its sessions immediately.
- **L6** A password has at least 12 characters. A login lasts 7 days. A new password ends all earlier logins. When an admin changes someone's email, the old password, logins and links end and the new address gets its own link.
- **L7** The first admin comes from a setting. The server prints a one-time link for that person until they have chosen a password.

### Access by user type
- **A1** There are four user types: admin, operations, supplier and brand. Each user has exactly one.
- **A2** Access follows this table. Anything not listed is refused.
- **A3** Only admins can create users or change a user type. The last active admin cannot be disabled or changed to another type.
- **A4** When a brand or supplier is switched off, its users cannot use the portal.

| Action | Admin | Operations | Supplier | Brand |
|---|---|---|---|---|
| See orders | All | All | Own factories only | Own brand only |
| Create and edit orders | Yes | Yes | No | No |
| Cancel orders | Yes | No | No | No |
| Send progress updates | No | No | Own orders | No |
| Verify or send back updates | Yes | Yes | No | No |
| Upload reports | Yes | Yes | No | No |
| Import orders | Yes | Yes | No | No |
| Export orders | All | All | Own orders | Own orders |
| Brand status report | All | All | No | Own brand |
| Internal report | Yes | Yes | No | No |
| Open reports | All | All | Own orders, if shared | Own orders, if shared |
| Manage brands, suppliers, factories | Yes | No | No | No |
| Manage users and access | Yes | No | No | No |
| Change stages and duty rates | Yes | No | No | No |
| See the activity history | Yes | No | No | No |

### Orders and stages
- **O1** Admins and operations create and edit orders: item, quantity, brand, factory, start date. A new start date moves the planned dates with it. Brand and factory cannot change after the first update or document, because the new company would see earlier reports. Admins can reopen a cancelled order.
- **O2** Admins can add, rename, reorder and remove stages, and set the planned day for each.
- **O3** Each product type has its own stage list.
- **O4** A running order keeps the stages it started with.
- **O5** Status is calculated: on track, at risk (1 to 5 days late), late (more than 5 days), shipped.
- **O6** The starting stage list is: order confirmed, sample approved, materials in, cutting, stitching, finishing, final inspection, shipped.

### Updates
- **U1** A supplier sends an update with a note, up to 3 optional photos and "this stage is complete". At most 20 updates per order can wait for a check.
- **U2** Every update waits for a Lederlink check. The brand does not see it before that.
- **U3** Admin or operations staff verify it, or send it back with a reason. The supplier can correct and resend.
- **U3a** An update that contains the factory or supplier name cannot be verified. A reason that contains the brand name cannot be sent back. The item of an order may contain none of these names, and its purchase order number not the factory or supplier name. Accents, spaces, lookalike letters and invisible characters do not get around this check. Names under 6 letters count only as separate words, so staff still read every text.
- **U4** Verifying a completed stage moves the order forward and recalculates dates.
- **U5** The system records who sent, verified or returned each update, and when.

### Reports and photos
- **R1** Admins and operations attach reports to an order: sample, inline and final inspection, purchase order, shipping documents.
- **R2** Each sample has a report.
- **R3** Files open only for people allowed to see that order. Staff choose who sees each document: staff only, brand, supplier or both. The default is staff only, because a document can contain a factory or brand name. Only staff see the original file name, because it can contain a name too.

### Import, export and reports
Brands never have to enter data. They send what they already have, and Lederlink staff bring it in.

- **I1** Staff can import orders from Excel and CSV files. At most 10 MB and 500 rows per file.
- **I2** Staff can pull orders from a Google Sheet that the brand has shared with Lederlink, read-only, by pressing a button. Nothing is written to the brand's sheet.
- **I3** Staff match the brand's columns to ours once. The match is remembered for that brand.
- **I4** Every import shows a preview first: new orders, changes, possible duplicates and errors. Nothing is saved until staff confirm, and then all of it is saved or none. Rows with errors are left out only if staff choose that. An order that already exists keeps its own start date when the row has none. A shipped order is never changed: without a purchase order number, the same item counts as a repeat order, unless quantity and start date are the same too.
- **I5** The original file or a copy of the pulled sheet is kept, so any order can be traced to its source.
- **I6** PDF, Word and email documents are attached to the order, and staff enter the details by hand. Automatic reading of documents can come later.
- **E1** Orders and their status can be exported to Excel and CSV. An export contains only what that user may see on screen.
- **E2** Status report per brand: all orders, stage, planned and expected dates, delays and verified updates, ready to print or save as PDF.
- **E3** Internal report for staff: late orders, delays by supplier and updates waiting for a check.

### Notifications
- **N1** Email alerts are built in but switched off by default. A third-party service can be connected later.

## 6. Privacy rules

These rules must never fail. Each one has its own tests.

- **P1** A brand sees only its own orders. A supplier sees only orders for its own factories.
- **P2** A brand sees the factory's city and country, never its name.
- **P3** Brands never see unverified or returned updates.
- **P4** Suppliers do not see brand names. A factory cannot move to another supplier, because its orders would move along.
- **P5** Hidden location data is removed from photos on upload, because it could reveal the factory. PDF, Word, Excel and email files are not changed, so staff check them before sharing, also for hidden sheets and author names.
- **P6** Passwords, keys, customer data and photos without confirmed rights never enter the code repository.

## 7. Quality

- **Q1** 100% coverage from unit and integration tests together: lines, branches, functions and statements. A change below 100% is blocked.
- **Q2** Browser tests cover the main journeys for all four user types, on desktop and phone sizes.
- **Q3** Every change is reviewed by the AI reviewers, whoever wrote it.
- **Q4** Changes to login, permissions, database, pipeline or secrets need approval from a person.
- **Q5** A non-technical owner can ask Claude for a change in plain words, and the process runs without being asked for.

## 8. Cost and hosting

- **C1** Everything runs locally first.
- **C2** Later, one small AWS server within the free plan. Target: no AWS cost for six months.
- **C3** A nightly database backup is kept outside the server, and restoring it is tested. Until the server exists, `npm run backup` makes one on this computer and `npm run backup:check` restores it into a test database. Backups are kept for 14 days, and the newest three always. On a real server they must be encrypted with `BACKUP_KEY`, and a damaged or incomplete one is refused.

## 9. Not in the first version

Payments, invoicing, chat, mobile apps, other languages, testimonials, automatic duty updates, automatic reading of PDFs, automatic background sync with Google Sheets, multiple servers.

## 10. Needed before real customers

- Registered company name and address, and a legal review of the legal pages
- Domain, email address and WhatsApp number
- Written proof of the rights to the website photos, for example licences or the photographer's agreement. The owner confirmed them on 27 December 2026
- Permission before naming WGSN or using its content
- A fresh check of all duty rates
- Private repository

## 11. Confirmed by the owner on 27 December 2026

1. Each product type has its own stages (O3).
2. Suppliers do not see brand names (P4).
3. No contact form for now (W3).
4. One named owner approves sensitive changes (Q4).
5. Operations staff can create and edit orders and verify updates, but not cancel orders or manage users, companies, stages or rates (A2).
