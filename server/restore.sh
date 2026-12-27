#!/bin/sh
# Brings a backup back next to the present data: ./restore.sh <backup> <new name>
# Nothing changes for visitors until the two settings it prints are in .env.
set -eu
cd "$(dirname "$0")"
[ $# -eq 2 ] || { echo "Usage: restore.sh <backup> <new name>" >&2; exit 2; }
./site.sh run --rm tools node scripts/restore.mjs "$1" "$2"
./site.sh run --rm tools chown -R node:node "/data/restored/restored-$2"
# An older backup still lacks the database changes that the present version needs.
DB_NAME=$2 UPLOADS="restored/restored-$2" ./site.sh run --rm tools node scripts/migrate.mjs
echo
echo "To use it, put these two lines into .env and run: ./site.sh up -d --wait app"
echo "DB_NAME=$2"
echo "UPLOADS=restored/restored-$2"
