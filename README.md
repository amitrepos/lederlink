# Lederlink

Website and order portal for a leather sourcing agency.

- **Website:** what we do, products, process and a sourcing cost simulator
- **Portal "Lederlink Connect":** brands follow their orders, suppliers report progress, staff check every update before a brand sees it. Orders come in from Excel, CSV or Google Sheets, and go out as reports.

**Status:** runs completely on one computer. Hosting on the internet is not set up yet, see [Put it on the internet](#put-it-on-the-internet).

## For the owner: start it with Claude

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Node.js](https://nodejs.org) (version 24), and open Docker Desktop.
2. Download this project and open its folder in [Claude Code](https://claude.com/claude-code).
3. Write: **"Read README.md and start the application."**

Later, ask for changes in plain words. Claude follows the process in [CLAUDE.md](CLAUDE.md).

## For Claude: set it up on a computer

Do these steps in order. Stop and explain in plain words if one fails.

1. **Check the tools.** `docker info` must work and `node --version` should be 24 or later. If something is missing, ask the owner to install it.
2. **Check the ports.** 3000 (website) and 5433 (database) must be free. Do not stop programs you did not start: ask.
3. **Install.** `npm ci`
4. **Start.** `npm run local`, in the background, because it keeps running. It creates `.env` from `.env.example`, starts the database, prepares its tables and starts the site.
5. **Add sample data (optional).** In a second terminal: `npm run demo`. The logins are in [docs/test-logins.md](docs/test-logins.md). They are public, so never use them on a real server.
6. **Check it.** http://localhost:3000 shows the website and http://localhost:3000/connect the login. Tell the owner both addresses.

To stop: end `npm run local`, then `docker compose stop`. Never run `docker compose down -v`: it deletes all data.

### Start without sample data

Set `FIRST_ADMIN_EMAIL` in `.env` and start again. The server prints a one-time link for the first admin, who then invites everyone else.

### Settings

All settings are in `.env`, explained in [.env.example](.env.example). Change a value and start again. Never put `.env` into git.

| Setting | Needed for |
| --- | --- |
| `COMPANY_NAME`, `COMPANY_ADDRESS`, `CONTACT_EMAIL`, `CONTACT_WHATSAPP` | Contact and legal pages. Placeholders until the company is registered |
| `EMAIL_ENABLED`, `EMAIL_API_KEY` | Email alerts. Off by default |
| `BACKUP_KEY` | Encrypts backups. Keep a copy elsewhere: without it nobody can open them |
| `SECRET_KEY` | Protects login records. Needed only on a real server |
| `GOOGLE_SHEETS_KEY` | Importing from Google Sheets. Excel and CSV work without it |

## Put it on the internet

**Not possible yet.** The server setup is Phase 5 in [docs/3-tasks.md](docs/3-tasks.md): AWS account, HTTPS, secrets, nightly backups and a way back after a bad release.

Claude: do not improvise a deployment, not even "just for a test". The local setup is made for one computer: its database has no password and the demo logins are public. Instead:

1. Do the open tasks of Phase 5 in order, starting with 5.4c.
2. Ask the owner before each step that costs money, creates an account or changes something outside this computer.
3. Finish the list "Needed before real customers" in [docs/1-requirements.md](docs/1-requirements.md) before real data goes in.

## Backups

| Command | Does |
| --- | --- |
| `npm run backup` | Saves the database and all files in `backups/` |
| `npm run backup:check` | Proves that the newest backup can be restored |
| `npm run backup:restore -- <backup> <new name>` | Restores it next to the present data, never over it |

Backups hold private data and are not in git. Copy them to a safe place yourself.

## Read more

| File | Content |
| --- | --- |
| [CLAUDE.md](CLAUDE.md) | How every change is made, and all test commands |
| [RULES.md](RULES.md) | Must and must not |
| [docs/1-requirements.md](docs/1-requirements.md) | What we build |
| [docs/2-design.md](docs/2-design.md), [docs/4-database.md](docs/4-database.md) | How it works |
| [docs/3-tasks.md](docs/3-tasks.md) | What is done and what comes next |

All rights reserved. The code is visible to the public but not licensed for reuse.
