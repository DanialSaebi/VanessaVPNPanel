#!/bin/sh
set -eu
umask 077
src=$(cd "$(dirname "$0")" && pwd)
cd "${1:-/opt/openvpn-chain}"
test -f data/users.db && test -f data/settings && test -f .env && test -x xray || {
  echo "Expected an initialized gateway directory" >&2
  exit 1
}
test "$src" != "$PWD" || { echo "Run from a separate checkout." >&2; exit 1; }
stage=$(mktemp -d)
trap 'rm -rf "$stage"' EXIT
cp -r "$src/files" "$src/Dockerfile" "$src/Panel" xray "$stage/"
docker build -t openvpn-gateway/panel:1.4.0 -f "$stage/Panel" "$stage"
docker build -t openvpn-gateway/vpn:1.5.0 "$stage"
backup=$(mktemp -d "$HOME/vanessa-backup.XXXXXXXX")
echo "Backup: $backup"
files="Panel Dockerfile Caddyfile app.py routing.py index.html account.html logs.py edge.sh compose.yaml"
for file in $files files; do
  if [ -e "$file" ]; then cp -a "$file" "$backup/"; fi
done
cp -p data/settings "$backup/"
if [ -f data/subscription.key ]; then cp -p data/subscription.key "$backup/"; fi
python3 - "$backup" <<'PY'
import sqlite3,sys
with sqlite3.connect("file:data/users.db?mode=ro",uri=True) as db,sqlite3.connect(sys.argv[1]+"/users.db") as out:
    db.backup(out)
    assert out.execute("pragma integrity_check").fetchone()[0]=="ok"
PY
cp -a "$src/files/." files/
for file in $files; do
  install -m 600 "$src/$file" "$file.new"
  mv "$file.new" "$file"
done
docker compose config -q
docker compose up -d --force-recreate --no-build
docker compose ps
