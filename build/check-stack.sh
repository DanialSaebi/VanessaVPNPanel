#!/bin/sh
# Run only against the isolated release project on the CI runner.
set -eu
image=$1
export DOMAIN=example.org COMPOSE_PROJECT_NAME=vanessa-release-check
stage=$(mktemp -d)
cp docker-compose.yml "$stage/"
cd "$stage"
trap 'docker compose down -v' EXIT
mkdir data tls
node --input-type=module <<'JS'
import {DatabaseSync} from "node:sqlite"
const db=new DatabaseSync("data/users.db")
db.exec("create table users(username text, pass text,vol_used integer,ports text);insert into users values('sample','placeholder',9000000000,'8443')")
db.close()
JS
docker compose up -d --wait --wait-timeout 90 --pull never panel
test "$(docker compose ps --format '{{.Name}}' database)" = "VanessaVPNPanel-database"
docker compose exec -T panel node /panel/main.mjs snapshot >snapshot.db
node --input-type=module <<'JS'
import {DatabaseSync} from "node:sqlite"
import assert from "node:assert/strict"
const db=new DatabaseSync("snapshot.db")
assert.equal(db.prepare("select vol_used from users where username='sample' and ports='8443'").get().vol_used,9000000000)
JS
docker compose exec -T panel sh -ec '
  test -s /bundle/docker-compose.yml && test -x /opt/entrypoint.sh
  ! command -v python3
  test -x /opt/vpn
  openvpn --version >/dev/null
  xray version >/dev/null
  caddy validate --config /etc/caddy/Caddyfile
  node --input-type=module -e "import {iran} from \"/panel/domain/routing.mjs\";iran(\"iran-ip\");iran(\"iran-sites\");"'
docker compose exec -T panel sh -ec '
  printf "test-user\nrandom-test-password\n" >/tmp/auth
  hash=$(echo random-test-password | openssl passwd -6 -stdin)
  node --input-type=module - "$hash" <<\JS
import {query,pool} from "/panel/infrastructure/database.mjs"
await query("insert into users(username,pass) values($1,$2)",["test-user",process.argv[2]])
await pool.end()
JS
  /opt/vpn auth /tmp/auth
  if VPN_PORT=8444 /opt/vpn auth /tmp/auth; then exit 1;fi
  username=test-user /opt/vpn connect
  username=test-user bytes_sent=4000000000 bytes_received=50 /opt/vpn disconnect'
docker compose exec -T database psql -U root -d vanessa -Atc "select vol_used from users where username='test-user'" | grep -qx 4000000050
docker cp "$(docker compose ps -q panel):/bundle/export.sh" .
archive=$(sh export.sh)
unzip -Z1 "$archive" >entries
for entry in data/users.db images.tar docker-compose.yml; do grep -qx "$entry" entries; done
if grep -Eq '^postgres/|^data/postgres.ready$' entries; then exit 1; fi
