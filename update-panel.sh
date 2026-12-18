#!/bin/sh
# Upgrade only the panel of an existing VanessaVPN 1.3 gateway.
set -eu
umask 077
src=$(cd "$(dirname "$0")" && pwd)
sh "$src/bootstrap.sh"
cd "${1:-/opt/VanessaVPNPanel}"
test -f data/users.db && test -f data/settings && test -f .env || {
  echo "Expected an initialized gateway directory" >&2
  exit 1
}
test "$src" != "$PWD" || { echo "Run the updater from a separate checkout." >&2; exit 1; }
mkdir -p files
cp "$src/edge.sh" edge.sh
cp "$src/files/events.awk" files/events.awk
# Build before touching live files. The existing VPN and edge keep running.
sh "$src/build.sh" panel
backup=$(mktemp -d "$HOME/vanessa-panel-backup.XXXXXXXX")
echo "Backup directory: $backup"
for file in Panel requirements.txt packages.sh build.sh bootstrap.sh app.py releases.py up.sh setup-updates.sh update-worker.py admin_auth.py routing.py index.html account.html logs.py compose.yaml; do
  if [ -f "$file" ]; then cp -p "$file" "$backup/"; fi
done
cp -p data/settings "$backup/"
if [ -f data/subscription.key ]; then cp -p data/subscription.key "$backup/"; fi
python3 - "$backup" <<'PY'
import sqlite3,sys
with sqlite3.connect("file:data/users.db?mode=ro",uri=True) as db,sqlite3.connect(sys.argv[1]+"/users.db") as out:
    db.backup(out)
    assert out.execute("pragma integrity_check").fetchone()[0]=="ok"
PY
for file in Panel requirements.txt packages.sh build.sh bootstrap.sh app.py releases.py up.sh setup-updates.sh update-worker.py admin_auth.py routing.py index.html account.html logs.py compose.yaml; do
  install -m 600 "$src/$file" "$file.new"
  mv "$file.new" "$file"
done
install -m 600 "$src/VERSION" VERSION.new
mv VERSION.new VERSION
sh setup-updates.sh
docker compose config -q
docker compose up -d --no-deps --force-recreate --no-build --pull never panel
for i in $(seq 1 25); do
  if docker compose exec -T panel python -c 'import urllib.request; assert urllib.request.urlopen("http://127.0.0.1:8080/favicon.svg",timeout=2).status==200' 2>/dev/null; then
    echo "Panel is ready"
    exit 0
  fi
  sleep 1
done
echo "Panel health check failed. Review docker compose logs panel" >&2
exit 1
