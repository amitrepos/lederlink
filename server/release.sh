#!/bin/sh
# Puts a version online: ./release.sh <version>
# If the new version is not healthy, or the release is interrupted, the version before comes back.
set -eu
cd "$(dirname "$0")"
[ $# -eq 1 ] || { echo "Usage: release.sh <version>" >&2; exit 2; }
# The name goes into a settings file, so it may not bring other settings along.
case $1 in *[!A-Za-z0-9._-]* | '') echo "A version has only letters, numbers, dots and dashes" >&2; exit 2 ;; esac
umask 077
rm -f failed.log
echo "VERSION=$1" > next
new() { docker compose --env-file .env --env-file next "$@"; }

go_back() {
  trap '' HUP INT TERM
  # The log is not printed, because it can contain the login link of the first admin.
  new logs --no-color app web > failed.log 2>&1 || true
  echo "Version $1 did not go online. The reason is in failed.log" >&2
  if [ ! -f current ]; then
    new stop app web || true
  elif ./site.sh up -d --wait --wait-timeout 90 app web; then
    echo "The version before is online again: $(cat current)" >&2
  else
    echo "THE SITE IS DOWN: the version before did not start either. Check .env first" >&2
  fi
  rm -f next
  exit 1
}

new up -d --wait db
if [ -f current ]; then
  echo "Saving a backup first..."
  new run --rm tools node scripts/backup.mjs
fi
# Docker creates this folder for the administrator, but the site must write there.
new run --rm tools chown node:node /data/uploads
# Database changes also work with the version before, so they stay when we go back.
new run --rm tools node scripts/migrate.mjs

trap 'go_back "$1"' HUP INT TERM
new up -d --wait --wait-timeout 90 app web || go_back "$1"
mv next current
echo "Online: $1"
