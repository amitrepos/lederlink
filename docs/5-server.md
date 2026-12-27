# Lederlink: server

Status: the setup is ready to try on a normal computer. There is no AWS server yet.
Rules: [C2, C3, L4, P6] in the [requirements](1-requirements.md).

## What runs

| Part | Job |
| --- | --- |
| `web` (Caddy) | The only part that faces the internet. HTTPS with automatic certificates, limits for uploads |
| `app` | The website and portal. It has no open port, no special rights and does not know the key of the backups |
| `db` (Postgres) | The database. It has no open port and no way to the internet |
| `tools` | Starts only for database changes and backups, then ends |

Each version has three images with the same version name: `<IMAGES>-app`, `<IMAGES>-tools` and `<IMAGES>-web`. The rules of the web server are inside its image, so going back to an old version brings its rules back too.

All data is in one folder (`DATA`): the database, the uploaded files, the backups and the certificates.

## Try it on this computer

`npm run test:server` builds everything, starts it with made-up settings on its own ports, tries to break it and cleans up. This takes a few minutes. The list of what it proves is its output.

Not tried there: a restart of the whole server, a database change that fails, and a real certificate. A Mac is also less strict than Linux about who owns a file, so the trial must pass once on Linux before going live.

## Settings on the server

Two files next to `server/compose.yaml`, readable only by the administrator. Later they are filled from AWS Parameter Store.

`.env` needs everything from [.env.example](../.env.example) except `DATABASE_URL`, `UPLOAD_DIR` and `BACKUP_KEY`, and also:

| Setting | Meaning |
| --- | --- |
| `IMAGES` | Where the images are, without `-app` and the version |
| `DOMAIN` | The address without `https://`. `SITE_URL` is the same with `https://` |
| `DATA` | The folder for all data |
| `DB_PASSWORD` | Random letters and numbers only, because it becomes part of an address |

`.env.backup` contains only `BACKUP_KEY`, at least 32 random characters. Keep a copy outside the server: without it no backup can be opened.

The domain may only have an IPv4 address (an A record, no AAAA record). Otherwise the login limits would count all IPv6 visitors as one.

## Daily work

| Command in the folder `server` | Does |
| --- | --- |
| `./release.sh <version>` | Saves a backup, changes the database, starts the new version. If that one is not healthy or the release is interrupted, the version before comes back. Going back by hand: the same command with the old version |
| `./nightly.sh` | Saves a backup and proves that it can be restored. Ends with an error when anything fails |
| `./site.sh ps`, `./site.sh logs app` | Shows what runs, and the log |
| `./restore.sh <backup> <new name>` | Brings a backup back next to the present data, adds newer database changes and prints the two settings that switch to it |

When a release fails, the reason is in `failed.log`. Never copy that file into a public place: it can contain the login link of the first admin.

## Risks we accept

- `tools` may control Docker, which means the whole server. It has no open port, runs only for a moment and only with our own commands.
- A backup without encryption opens only with `--not-encrypted`. Use that only for a file that never left our hands, because nothing shows whether somebody changed it.

## Still open

- Copying the backups to private storage outside the server, and an alert when the night fails
- Reading the settings from Parameter Store
- Building the images on GitHub and starting a release
- Measuring the memory with six accepted uploads of large photos, and choosing the server size. The limits of the site and the database add up to 1.3 GB, so the server needs about 2 GB
- Removing the images of old versions, so they do not fill the disk
- A limit for uploads of one visitor. Today six uploads at once are allowed for all visitors together, so someone could block them for a while. Because every form in the portal counts as an upload, saving orders and updates would be blocked too. Opening pages still works
