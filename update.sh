#!/bin/sh
set -eu
umask 077
src=$(cd "$(dirname "$0")" && pwd)
sh "$src/bootstrap.sh"
cd "${1:-/opt/VanessaVPNPanel}"
test -f data/users.db && test -f data/settings && test -f .env && test -x xray || {
  echo "Expected an initialized gateway directory" >&2
  exit 1
}
test "$src" != "$PWD" || { echo "Run from a separate checkout." >&2; exit 1; }
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -r "$src/VERSION" "$src/files" "$src/Dockerfile" "$src/Panel" "$src/build.sh" "$src/packages.sh" "$src/requirements.txt" xray "$stage/"
sh "$stage/build.sh"
backup=$(mktemp -d "$HOME/vanessa-backup.XXXXXXXX")
echo "Backup: $backup"
files="Panel Dockerfile Caddyfile requirements.txt packages.sh bootstrap.sh build.sh app.py releases.py up.sh setup-updates.sh update-worker.py admin_auth.py routing.py index.html account.html logs.py edge.sh compose.yaml update-iran.sh export.sh archive.py start.sh menu.sh"
for file in $files files VERSION; do
  if [ -e "$file" ]; then cp -a "$file" "$backup/"; fi
done
cp -p .env data/settings "$backup/"
for file in panel_path subscription.key admin salt setup revision; do
  if [ -f "data/$file" ]; then cp -p "data/$file" "$backup/"; fi
done
python3 - "$backup" <<'PY'
import sqlite3,sys
with sqlite3.connect("file:data/users.db?mode=ro",uri=True) as db,sqlite3.connect(sys.argv[1]+"/users.db") as out:
    db.backup(out)
    if out.execute("pragma integrity_check").fetchall() != [("ok",)]:
        raise SystemExit("Database backup failed integrity check")
    if not out.execute("select 1 from sqlite_master where type='table' and name='users'").fetchone():
        raise SystemExit("Missing users table in database backup")
PY
rollback() {
  trap - EXIT
  echo "Update failed. Restoring previous application files from $backup." >&2
  for file in $files VERSION; do
    if [ -f "$backup/$file" ]; then
      cp -p "$backup/$file" "$file.new"
      mv "$file.new" "$file"
    fi
  done
  cp -a "$backup/files/." files/
  docker compose up -d --force-recreate --no-build --pull never
}
trap 'rm -rf "$stage"; rollback' EXIT
cp -a "$src/files/." files/
for file in $files; do
  install -m 600 "$src/$file" "$file.new"
  mv "$file.new" "$file"
done
install -m 600 "$src/VERSION" VERSION.new
mv VERSION.new VERSION
sh setup-updates.sh
docker compose config -q
docker compose up -d --force-recreate --no-build --pull never
docker compose ps
for attempt in $(seq 1 30); do
  if docker compose exec -T panel python -c 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8080/favicon.svg", timeout=2)' 2>/dev/null; then
    trap 'rm -rf "$stage"' EXIT
    break
  fi
  [ "$attempt" -lt 30 ] || { echo "Panel health check failed." >&2; exit 1; }
  sleep 1
done
sh menu.sh --install-command
