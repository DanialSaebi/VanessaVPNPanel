#!/bin/sh
set -eu
umask 077
progress() {
  if [ "${VANESSA_PROGRESS:-}" = 1 ]; then printf '%s\n' "$1" >&3; fi
}
progress prepare
src=$(cd "$(dirname "$0")" && pwd)
cd "${1:-/opt/VanessaVPNPanel}"
progress check:layout
test "$src" != "$PWD"
test -s .env && test -s data/settings && test -f docker-compose.yml || exit 1
test -f data/users.db || test -f data/postgres.ready || exit 1
progress check:restore
test ! -S data/restore.sock || {
  echo "Restore in progress"
  exit 1
}
progress check:lockfile
stamp=$(mktemp data/deployment.XXXXXXXX)
mv -fT "$stamp" data/deployment.lock
trap 'rm -f data/deployment.lock' EXIT
progress check:bootstrap
sh "$src/bootstrap.sh"
progress check:images
sh "$src/build.sh"
files="update-space.mjs update-errors.mjs access.mjs certificates.mjs network.mjs manage.mjs control.mjs compose-hashes docker-compose.yml VERSION install.sh menu.sh bootstrap.sh build.sh start.sh archive.sh export.sh recovery.sh remove.sh setup-updates.sh up.sh update.sh"
progress check:dockerRoot
docker_root=$(docker info --format '{{.DockerRootDir}}')
progress check:dbSize
estimate=0
if [ -f data/postgres.ready ]; then
  estimate=$(docker compose exec -T database psql -X -U root -d vanessa -Atqc "SELECT pg_total_relation_size('public.users')")
fi
plan_space() {
  node "$src/update-space.mjs" "$docker_root" "$estimate" "$1" $files
}
progress check:storage
preview_dir() {
  case "$1" in
    install) mktemp -d "$PWD/.vanessa-preview.XXXXXXXX" ;;
    backup) mktemp -d "$HOME/.vanessa-preview.XXXXXXXX" ;;
    *)
      echo "Invalid preview location" >&2
      return 1
      ;;
  esac
}
stage=$(plan_space -)
progress check:backup
backup=$(mktemp -d "$HOME/vanessa-backup.XXXXXXXX")
echo "Backup: $backup"
for file in $files; do
  test -s "$src/$file"
  if [ -f "$file" ]; then cp -p "$file" "$backup/"; fi
done
cp -p .env data/settings "$backup/"
for file in panel_path subscription.key admin salt setup revision; do
  if [ -f "data/$file" ]; then cp -p "data/$file" "$backup/"; fi
done
progress check:staging
candidate=$(preview_dir "$stage")
alternate=''
project=vanessapreview$$
phase=prepare
probe=''
migration=no
preview() { docker compose -p "$project" -f "$candidate/docker-compose.yml" "$@"; }
recover() {
  result=$?
  trap - EXIT INT TERM HUP
  set +e
  if [ "$phase" != prepare ]; then
    progress rollback
    echo "Update failed. Restoring previous release." >&2
    if [ "$migration" = yes ] && [ -d postgres ]; then
      docker compose down
      mv postgres "$backup/postgres-failed"
      rm -f data/postgres.ready
    fi
    for file in $files; do
      if [ -f "$backup/$file" ]; then
        cp -p "$backup/$file" "$file.new" && mv "$file.new" "$file"
      else
        rm -f -- "$file"
      fi
    done
    # Restart old services even when the new manager did not register.
    if [ "$phase" = manager ]; then
      sh setup-updates.sh
      sh menu.sh --install-command
    fi
    if docker compose up -d --wait --wait-timeout 120 --no-build --pull never; then
      progress reverted
    else
      progress recovery
      echo "Rollback needs attention: $backup" >&2
    fi
  fi
  if [ -n "$probe" ]; then docker rm -f "$probe" >/dev/null 2>&1; fi
  if [ -f "$candidate/docker-compose.yml" ]; then preview down -v >/dev/null 2>&1; fi
  rm -f data/deployment.lock
  if [ -n "$alternate" ]; then rm -r -- "$alternate"; fi
  rm -r -- "$candidate"
  exit "$result"
}
trap recover EXIT
trap 'exit 1' INT TERM HUP
cp .env "$candidate/.env"
cp "$src/docker-compose.yml" "$candidate/next.yml"
progress check:mapping
node "$src/control.mjs" render "$candidate/next.yml"
progress check:compose
docker compose --env-file .env -f "$candidate/next.yml" config -q
image=ghcr.io/danialsaebi/vanessavpnpanel/panel:$(cat "$src/VERSION")
progress check:validation
docker run --rm --network none --env-file .env -v "$PWD/tls:/data:ro" "$image" sh -ec '
  sh /edge.sh validate
  openvpn --version >/dev/null
  test -x /opt/vpn
  xray version >/dev/null'
progress snapshot
if [ -f data/postgres.ready ]; then
  # Read the live database through the current socket without upgrading its schema.
  docker run --rm --network none --volumes-from "$(docker compose ps -q panel):ro" "$image" node --disable-warning=ExperimentalWarning /panel/main.mjs snapshot >"$backup/users.db"
else
  progress check:migration
  test ! -e postgres
  progress check:sqlite
  migration=yes
  sqlite3 -readonly data/users.db ".backup '$backup/users.db'"
fi
progress check:integrity
test "$(sqlite3 -readonly "$backup/users.db" 'pragma integrity_check')" = ok
progress check:storage
actual_stage=$(plan_space "$backup/users.db")
if [ "$stage" != "$actual_stage" ]; then
  progress check:staging
  alternate=$(preview_dir "$actual_stage")
  cp "$candidate/.env" "$candidate/next.yml" "$alternate/"
  previous=$candidate
  candidate=$alternate
  alternate=$previous
fi
progress check:previewFiles
mkdir "$candidate/data"
for f in settings admin salt subscription.key users.db; do
  if [ -f "$backup/$f" ]; then cp "$backup/$f" "$candidate/data/"; fi
done
# Separate PostgreSQL cluster, socket and data. No public ports or host worker.
sed -e '/container_name:/d' -e '/^  edge:/,/^  panel:/{ /^  panel:/!d; }' -e '/^  openvpn:/,$d' -e 's|,"/var/lib/vanessa-updates:/var/lib/vanessa-updates:ro"||' "$candidate/next.yml" >"$candidate/docker-compose.yml"
sed -i 's|\./postgres:/var/lib/postgresql|preview-db:/var/lib/postgresql|; /^  pg-socket:$/a\  preview-db:' "$candidate/docker-compose.yml"
progress preview
preview up -d --wait --wait-timeout 90 --pull never panel
progress check:preflight
preview exec -T panel node --disable-warning=ExperimentalWarning /panel/main.mjs preflight
# Exercise the gateway against a disposable copy with no public network or ports.
progress gateway
probe=$(docker run -d --network none --tmpfs /data/pki:mode=0700 --device /dev/net/tun --cap-add NET_ADMIN \
  --volumes-from "$(preview ps -q panel)" --entrypoint /opt/entrypoint.sh "$image")
progress check:vpnProbe
for attempt in $(seq 1 45); do
  if docker exec "$probe" /opt/vpn health >/dev/null 2>&1; then break; fi
  test "$attempt" -lt 45 || {
    echo "VPN preflight failed. Current services unchanged."
    exit 1
  }
  sleep 1
done
progress check:cleanup
docker stop -t 12 "$probe" >/dev/null
docker rm "$probe" >/dev/null
probe=''
preview down -v
progress check:settings
cmp -s "$backup/settings" data/settings || {
  echo "Settings changed. Retry update."
  exit 1
}
progress check:installFiles
for file in $files; do
  source="$src/$file"
  if [ "$file" = docker-compose.yml ]; then source="$candidate/next.yml"; fi
  install -m 600 "$source" "$file.new"
done
progress switch
progress check:restore
test ! -S data/restore.sock || exit 1
progress check:replace
phase=switch
if [ "$migration" = yes ]; then docker compose stop openvpn panel; fi
for file in $files; do mv "$file.new" "$file"; done
# Keep existing containers running until their replacement is needed.
progress check:panel
docker compose up -d --wait --wait-timeout 120 --no-build --pull never panel
progress https
docker compose up -d --wait --wait-timeout 100 --no-build --pull never edge
progress check:edgeCheck
docker compose exec -T edge curl -fsS --retry 8 --retry-delay 1 --retry-connrefused --max-time 3 http://127.0.0.1:2019/config/apps/http/servers/ >/dev/null
progress vpn
docker compose up -d --wait --wait-timeout 120 --no-build --pull never openvpn
phase=manager
progress manager
sh setup-updates.sh
progress check:menu
sh menu.sh --install-command
progress check:status
phase=prepare
docker compose ps
