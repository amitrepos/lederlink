#!/bin/sh
# Every night: save a backup and prove that it can be restored [C3].
# It ends with an error when anything fails, so the server can send an alert.
set -eu
cd "$(dirname "$0")"
./site.sh run --rm tools node scripts/backup.mjs
./site.sh run --rm tools node scripts/restore.mjs --check
