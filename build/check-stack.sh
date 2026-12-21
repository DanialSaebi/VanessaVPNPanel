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
# The planner runs from the installation root. Inside this image, data/ is /data.
estimate=$(docker compose exec -T database psql -X -U root -d vanessa -Atqc "SELECT pg_total_relation_size('public.users')")
docker compose exec -T -w / panel sh -ec '
  test -s /bundle/update-errors.mjs
  test -f data/postgres.ready && test -s data/settings || {
    echo "Missing migrated PostgreSQL marker or settings under /data" >&2
    exit 1
  }
  export HOME=/tmp
  test "$(node /bundle/update-space.mjs /data "$1" - VERSION)" = install
  if VANESSA_PROGRESS=1 node /bundle/update-space.mjs /data 1000000000000000 - VERSION 3>/tmp/space-event 2>/tmp/space-error; then
    echo "Expected the oversized database estimate to fail" >&2
    exit 1
  fi
  grep -Eq "^space:[a-z,]+:[0-9]+:[0-9]+$" /tmp/space-event || {
    cat /tmp/space-error >&2
    exit 1
  }
' sh "$estimate"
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
# Exercise the generated edge configuration in the release image.
docker compose exec -T panel node --input-type=module <<'JS'
import {execFileSync} from "node:child_process"
import {writeFileSync} from "node:fs"
import {caddy,verifyPair} from "/shared/access.mjs"
import {bulk,directory} from "/panel/application/directory.mjs"
import {pool} from "/panel/infrastructure/database.mjs"
import assert from "node:assert/strict"
const host="demo.example.org"
execFileSync("openssl",["req","-x509","-newkey","rsa:2048","-nodes","-days","1","-subj","/CN="+host,"-addext","subjectAltName=DNS:"+host,"-keyout","/tmp/demo.key","-out","/tmp/demo.crt"],{stdio:"ignore"})
const {readFileSync}=await import("node:fs")
const cert=readFileSync("/tmp/demo.crt","utf8"),key=readFileSync("/tmp/demo.key","utf8")
verifyPair(host,cert,key)
assert.throws(()=>verifyPair("wrong.example.org",cert,key))
for(const [SSL_MODE,ACME_PORTS] of [["auto","80,443"],["auto","80"],["auto","443"],["proxy"],["existing"],["custom"],["http"]]){
 const cfg=caddy({SSL_MODE,ACME_PORTS,DOMAIN:host,SUB_DOMAINS:"old.example.org"}).replaceAll("/data/identity.","/tmp/demo.")
 writeFileSync("/tmp/Caddyfile",cfg)
 execFileSync("caddy",["validate","--config","/tmp/Caddyfile"],{stdio:"inherit"})
}
await pool.query("update users set vol_limit=10, duration_days=3 where username='sample'")
await bulk({action:"extend",names:["sample"],value:5},{})
await bulk({action:"quota",names:["sample"],value:1},{})
const page=await directory(new URLSearchParams("view=users&q=sample"),new Map(),true,new Map())
assert.equal(page.users[0].duration_days,8)
assert.equal(page.users[0].vol_limit,1073741834)
await pool.end()
JS
