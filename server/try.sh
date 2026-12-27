#!/bin/sh
# Tries the complete server setup on this computer with made-up settings: npm run test:server
# It uses its own names, ports and a temporary folder, and removes all of that at the end.
set -eu
cd "$(dirname "$0")/.."
root=$PWD
# The real name of the folder: under its short name on a Mac, Docker would keep the data to itself.
place=$(cd "$(mktemp -d)" && pwd -P)
data="$place/data"
site=https://localhost:18443
images=lederlink-try
failed=0
random() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
prove() { # what, expected, found
  if [ "$2" = "$3" ]; then echo "proved      $1"; else echo "NOT PROVED  $1: expected $2, found $3"; failed=1; fi
}
finish() {
  code=$?
  cd "$root"
  left=$(docker ps -aq --filter label=com.docker.compose.project=lederlink-try)
  [ -z "$left" ] || docker rm -f $left > /dev/null
  docker network rm lederlink-try_inside lederlink-try_outside > /dev/null 2>&1 || true
  # The files of the database belong to another user, so a container removes them.
  docker run --rm -v "$place:/place" postgres:17-alpine rm -rf /place/data
  rm -rf "$place"
  exit "$code"
}
trap finish EXIT
trap 'exit 1' INT TERM

echo "Building..."
for part in app tools web; do
  docker build -q -f server/Dockerfile --target $part -t $images-$part:good . > /dev/null
  docker tag $images-$part:good $images-$part:broken
  docker tag $images-$part:good $images-$part:echo
  docker tag $images-$part:good $images-$part:better
  docker tag $images-$part:good $images-$part:stuck
done
printf 'FROM %s\nCMD ["node", "-e", "process.exit(1)"]\n' $images-app:good | docker build -q -t $images-app:broken - > /dev/null
# The web server of this one starts, but never answers.
printf 'FROM %s\nCMD ["sleep", "600"]\n' $images-web:good | docker build -q -t $images-web:stuck - > /dev/null
# Stands in for the site: it answers with the address it was told, and slowly for uploads.
docker build -q -t $images-app:echo - > /dev/null <<ECHO
FROM $images-app:good
CMD ["node", "-e", "require('http').createServer((q, a) => { q.on('error', () => {}).resume(); setTimeout(() => a.end('address ' + q.headers['x-forwarded-for']), q.method === 'POST' ? 4000 : 0); }).listen(3000)"]
ECHO

cp -R server "$place/server"
mkdir "$data"
cat > "$place/server/.env" <<SETTINGS
PROJECT=lederlink-try
IMAGES=$images
DOMAIN=localhost
HTTP_PORT=18080
HTTPS_PORT=18443
DATA=$data
DB_PASSWORD=$(random)
SITE_URL=https://localhost
SECRET_KEY=$(random)
COMPANY_NAME=Server trial
COMPANY_ADDRESS=Nowhere
CONTACT_EMAIL=nobody@lederlink.example
CONTACT_WHATSAPP=+49 000 000000
EMAIL_ENABLED=false
FIRST_ADMIN_EMAIL=first@lederlink.example
SETTINGS
echo "BACKUP_KEY=$(random)" > "$place/server/.env.backup"
cd "$place/server"

status() { curl -sk -o /dev/null -m 60 -w '%{http_code}' "$@" || true; }
sql() { docker exec lederlink-try-db-1 psql -U lederlink -d lederlink -Atc "$1"; }
app() { docker exec lederlink-try-app-1 "$@"; }
release() { code=0; ./release.sh "$1" > "$place/release.log" 2>&1 || code=$?; }

release "$(printf 'good\nIMAGES=other')"
prove 'a version name that brings other settings is refused' 2 "$code"
release broken
prove 'a first version that is broken is refused' 1 "$code"
prove 'and is not taken for the present one' no "$([ -f current ] && echo yes || echo no)"
release good
[ "$code" = 0 ] || { tail -40 "$place/release.log"; exit 1; }
prove 'the site is online with HTTPS' 200 "$(status $site/)"
prove 'the health check finds the database' 200 "$(status $site/api/health)"
prove 'without HTTPS visitors are sent on' 308 "$(status http://localhost:18080/)"
prove 'browsers are told to always use HTTPS' 1 "$(curl -skI $site/ | grep -ci '^strict-transport-security')"
prove 'the database has no open port' '' "$(docker port lederlink-try-db-1)"
prove 'the site itself has no open port' '' "$(docker port lederlink-try-app-1)"
prove 'the first admin was invited' 1 "$(sql 'select count(*) from users')"
prove 'the login link is not in the output of a release' 0 "$(grep -c connect/password "$place/release.log" || true)"
prove 'the site does not know the key of the backups' 0 "$(app env | grep -c BACKUP_KEY || true)"
prove 'files can be saved' 700 "$(app sh -c 'umask 077; echo picture > /data/uploads/trial && mkdir /data/uploads/x && stat -c %a /data/uploads/x && rmdir /data/uploads/x')"
prove 'smaller photos can be kept' 0 "$(app sh -c 'mkdir -p .next/cache/images && touch .next/cache/images/x'; echo $?)"

head -c 200000 /dev/zero > "$place/medium"
head -c 31000000 /dev/zero > "$place/nearly"
head -c 34000000 /dev/zero > "$place/large"
prove 'a page takes no large files' 413 "$(status --data-binary "@$place/medium" $site/connect)"
# The site reads the whole form, then refuses it, because it does not come from one of its pages.
prove 'the portal takes files, and the site answers' 'Invalid Server Action request.' "$(curl -sk -m 60 -F "a=@$place/medium" $site/portal/orders)"
prove 'but none above 32 MB' 413 "$(status -F "a=@$place/large" $site/portal/orders)"
printf 'POST /portal/x HTTP/1.1\r\nHost: localhost\r\nTransfer-Encoding: chunked\r\n\r\nZZ\r\n' |
  openssl s_client -quiet -connect localhost:18443 -servername localhost > /dev/null 2>&1 || true
prove 'a broken request does not close the portal for others' 307 "$(status -d x $site/portal/orders)"
# The largest photo the site accepts, lying on its side. Drawing it again is the same work as in storage.ts.
app node -e "require('sharp')({ create: { width: 7700, height: 7700, channels: 3, background: '#a52', noise: { type: 'gaussian', mean: 128, sigma: 30 } } }).withMetadata({ orientation: 6 }).jpeg().toFile('/tmp/photo.jpg')" > /dev/null
app node -e "require('sharp')('/tmp/photo.jpg').rotate().resize({ width: 2000, height: 2000, fit: 'inside' }).jpeg({ quality: 82 }).toFile('/tmp/small.jpg').then((x) => console.log(x.width))" > "$place/photo" &
sent=$!
for i in 1 2 3 4 5 6; do
  status -F "a=@$place/nearly" $site/portal/orders > "$place/real-$i" &
  sent="$sent $!"
done
wait $sent
prove 'six of the largest uploads at once are handled' '400 400 400 400 400 400' "$(echo $(for i in 1 2 3 4 5 6; do cat "$place/real-$i"; echo; done))"
prove 'while the largest photo is drawn again' 2000 "$(cat "$place/photo")"
prove 'without running out of memory' 'false 0' "$(docker inspect -f '{{.State.OOMKilled}} {{.RestartCount}}' lederlink-try-app-1)"
echo "            (memory at most $(app cat /sys/fs/cgroup/memory.peak | awk '{print int($1/1048576)}') MB)"

release broken
prove 'a broken new version is refused' 1 "$code"
prove 'and the version before is back' 200 "$(status $site/api/health)"
prove 'it is remembered as the present one' 'VERSION=good' "$(cat current)"
prove 'a backup was made first, encrypted' 2 "$(docker run --rm -v "$data/backups:/backups" postgres:17-alpine find /backups -name '*.enc' | wc -l | tr -d ' ')"

./release.sh stuck > "$place/release.log" 2>&1 &
release=$!
for i in $(seq 60); do
  [ "$(docker inspect -f '{{.Config.Image}} {{.State.Running}}' lederlink-try-web-1 2> /dev/null)" = "$images-web:stuck true" ] && break
  sleep 1
done
prove 'a release is under way' "$images-web:stuck" "$(docker inspect -f '{{.Config.Image}}' lederlink-try-web-1)"
# What a lost connection does: the script and the command it waits for are both told to end.
kill -HUP $release; pkill -HUP -P $release || true
code=0; wait $release || code=$?
prove 'an interrupted release ends with an error' 1 "$code"
prove 'and the version before is back again' '200 VERSION=good' "$(status $site/api/health) $(cat current)"

code=0; ./nightly.sh > "$place/nightly.log" 2>&1 || { code=$?; tail -20 "$place/nightly.log"; }
prove 'the nightly backup works and can be restored' 0 "$code"
app rm /data/uploads/trial
backup=$(ls "$data/backups" | tail -1)
code=0; ./restore.sh "$backup" lederlink_new > "$place/restore.log" 2>&1 || { code=$?; tail -20 "$place/restore.log"; }
prove 'a backup is brought back next to the present data' 0 "$code"
grep -E '^(DB_NAME|UPLOADS)=' "$place/restore.log" >> .env
./site.sh up -d --wait app > /dev/null 2>&1
prove 'the site runs with the restored data' 200 "$(status $site/api/health)"
prove 'and has the restored files' picture "$(app cat /data/uploads/trial)"
prove 'and uses the restored database' 1 "$(app env | grep -c '^DATABASE_URL=.*/lederlink_new$')"

release better
prove 'a working new version goes online' '0 VERSION=better' "$code $(cat current)"
prove 'and keeps using the restored data' '200 picture 1' "$(status $site/api/health) $(app cat /data/uploads/trial) $(app env | grep -c '^DATABASE_URL=.*/lederlink_new$')"
code=0; ./nightly.sh > "$place/nightly.log" 2>&1 || { code=$?; tail -20 "$place/nightly.log"; }
prove 'the nightly backup also works with the restored data' 0 "$code"

# From here on only the web server is tried, with the stand-in behind it.
echo 'VERSION=echo' > current
./site.sh up -d app web > /dev/null 2>&1
sleep 3
for path in connect portal/orders; do
  answer=$(curl -sk -m 30 -H 'X-Forwarded-For: 6.6.6.6' -d x "$site/$path")
  prove "a made-up address is replaced at /$path" 1 "$(echo "$answer" | grep '^address [0-9a-f.:]*$' | grep -cv '6\.6\.6\.6')"
done
sent=''
for i in 1 2 3 4 5 6 7 8 9; do
  status -d x $site/portal/orders > "$place/upload-$i" &
  sent="$sent $!"
done
sleep 2
prove 'pages still open while many files are sent' 200 "$(status $site/)"
wait $sent
prove 'six uploads at once are taken' 6 "$(cat "$place"/upload-* | grep -o 200 | wc -l | tr -d ' ')"
prove 'and the others are asked to wait' 3 "$(cat "$place"/upload-* | grep -o 503 | wc -l | tr -d ' ')"
docker stop lederlink-try-app-1 > /dev/null
status "$site/connect/password/made-up-link" > /dev/null
prove 'the log of the web server contains no login links' 0 "$(docker logs lederlink-try-web-1 2>&1 | grep -c made-up-link || true)"
exit "$failed"
