#!/bin/sh
set -eu
umask 077
src=$(cd "$(dirname "$0")" && pwd)
sh "$src/bootstrap.sh"
cd "${1:-/opt/VanessaVPNPanel}"
{ test -f data/users.db || test -f data/postgres.ready; } && test -f data/settings && test -f .env || {
  echo "Expected an initialized gateway directory" >&2
  exit 1
}
test "$src" != "$PWD" || {
  echo "Run from a separate checkout." >&2
  exit 1
}
sh "$src/build.sh"
backup=$(mktemp -d "$HOME/vanessa-backup.XXXXXXXX")
echo "Backup: $backup"
files="domains.py listeners.py docker-compose.yml VERSION admin_auth.py releases.py install.py install.sh menu.sh bootstrap.sh build.sh start.sh export.sh archive.py recovery.py remove.sh setup-updates.sh up.sh update.sh update-worker.py"
for file in $files compose.yaml; do
  if [ -f "$file" ]; then cp -p "$file" "$backup/"; fi
done
cp -p .env data/settings "$backup/"
for file in panel_path subscription.key admin salt setup revision; do
  if [ -f "data/$file" ]; then cp -p "data/$file" "$backup/"; fi
done
migration=no
if [ -f data/postgres.ready ]; then
  docker compose exec -T panel python -m panel.infrastructure.database snapshot >"$backup/users.db"
  test -s "$backup/users.db"
else
  test ! -e postgres || {
    echo "Existing PostgreSQL directory. Check migration state."
    exit 1
  }
  migration=yes
  trap 'docker compose up -d --no-build --pull never' EXIT
  docker compose stop openvpn panel
  python3 - "$backup" <<'PY'
import sqlite3,sys
with sqlite3.connect("file:data/users.db?mode=ro",uri=True) as db,sqlite3.connect(sys.argv[1]+"/users.db") as out:
    db.backup(out)
    if out.execute("pragma integrity_check").fetchall() != [("ok",)]:
        raise SystemExit("Database backup failed integrity check")
    if not out.execute("select 1 from sqlite_master where type='table' and name='users'").fetchone():
        raise SystemExit("Missing users table in database backup")
PY
fi
rollback() {
  trap - EXIT
  echo "Update failed. Restoring previous application files from $backup." >&2
  if [ "$migration" = yes ] && [ -d postgres ]; then
    docker compose down
    mv postgres "$backup/postgres-failed"
    rm -f data/postgres.ready
  fi
  for file in $files compose.yaml; do
    if [ -f "$backup/$file" ]; then
      cp -p "$backup/$file" "$file.new"
      mv "$file.new" "$file"
    else
      rm -f -- "$file"
    fi
  done
  if [ -f setup-updates.sh ]; then sh setup-updates.sh; fi
  docker compose up -d --force-recreate --no-build --pull never
}
if [ -f compose.yaml ]; then grep -qx 'name: vanessavpnpanel' compose.yaml || exit 1; fi
trap rollback EXIT
if [ -f compose.yaml ]; then rm compose.yaml; fi
for file in $files; do
  install -m 600 "$src/$file" "$file.new"
  mv "$file.new" "$file"
done
python3 -I listeners.py
sh setup-updates.sh
docker compose config -q
docker compose up -d --force-recreate --wait --wait-timeout 120 --no-build --pull never
docker compose ps
for attempt in $(seq 1 30); do
  if docker compose exec -T panel python -c 'import urllib.request; urllib.request.urlopen("http://127.0.0.1:8080/favicon.svg", timeout=2)' 2>/dev/null; then
    trap - EXIT
    break
  fi
  [ "$attempt" -lt 30 ] || {
    echo "Panel health check failed." >&2
    exit 1
  }
  sleep 1
done
sh menu.sh --install-command
