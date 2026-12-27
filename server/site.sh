#!/bin/sh
# Looks after the present version, for example: ./site.sh ps, or: ./site.sh logs app
set -eu
cd "$(dirname "$0")"
[ -f current ] || { echo "No version is online yet. Start with release.sh" >&2; exit 1; }
exec docker compose --env-file .env --env-file current "$@"
