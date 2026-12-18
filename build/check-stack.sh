#!/bin/sh
# Run only against the isolated release project on the CI runner.
set -eu
image=$1
export DOMAIN=example.org COMPOSE_PROJECT_NAME=vanessa-release-check
stage=$(mktemp -d)
cp docker-compose.yml "$stage/"
cd "$stage"
trap 'docker compose down -v' EXIT
mkdir data
python3 - <<'PY'
import sqlite3
with sqlite3.connect("data/users.db") as db:
    db.execute("create table users(username text, pass text,vol_used integer,ports text)")
    db.execute("insert into users values (?,?,?,?)",("sample","placeholder",9000000000,"8443"))
PY
docker compose up -d --wait --wait-timeout 90 --pull never panel
test "$(docker compose ps --format '{{.Name}}' database)" = "VanessaVPNPanel-database"
docker compose exec -T panel python -m panel.infrastructure.database snapshot >snapshot.db
python3 - <<'PY'
import sqlite3
with sqlite3.connect("snapshot.db") as db:
    assert db.execute("select username,vol_used,ports from users").fetchall()==[("sample",9000000000,"8443")]
PY
docker cp "$(docker compose ps -q panel):/bundle/export.sh" .
docker cp "$(docker compose ps -q panel):/bundle/archive.py" .
archive=$(sh export.sh)
python3 - "$archive" <<'PYTHON'
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as backup:
    assert {"data/users.db", "images.tar", "docker-compose.yml"} <= set(backup.namelist())
    assert "data/postgres.ready" not in backup.namelist()
    assert not any(name.startswith("postgres/") for name in backup.namelist())
PYTHON
docker run --rm --network none -e DOMAIN "$image" sh -ec '
  test -s /bundle/docker-compose.yml
  test -x /opt/entrypoint.sh
  openvpn --version
  xray version
  caddy validate --config /etc/caddy/Caddyfile
  python -c "from panel.domain.routing import iran; assert iran(\"iran-ip\") and iran(\"iran-sites\")"'
