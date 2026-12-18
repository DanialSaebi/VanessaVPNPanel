#!/bin/sh
set -eu
umask 077
root=/opt/VanessaVPNPanel
if [ -f /etc/vanessa-panel.path ]; then root=$(cat /etc/vanessa-panel.path); fi
parent=$(dirname "$root")
test "$(realpath -m "$root")" = "$root"
exec 8<"$parent"
flock -n 8
if [ -d "$root" ]; then
  exec 9<"$root"
  flock -n 9
  grep -qx 'name: vanessavpnpanel' "$root/docker-compose.yml"
  test -f "$root/data/postgres.ready" || test -f "$root/data/users.db"
fi
if [ "$1" = 4 ]; then exec sh "$root/export.sh"; fi
test "$1" = 5
list=$(find "$parent" -maxdepth 1 -type f -name 'VanessaVPNPanel-*.zip' | sort -r)
printf '%s\n' "$list" | cat -n
printf 'Backup number or absolute ZIP path (Enter to cancel): '
read -r file
case "$file" in '') exit 1 ;; /*) ;; *[!0-9]*) exit 1 ;; *) file=$(printf '%s\n' "$list" | sed -n "${file}p") ;; esac
test -f "$file"
printf 'Restore %s? Only restore trusted exports. Archived code runs as root. Active users disconnect. Type RESTORE: ' "$file"
read -r answer
test "$answer" = RESTORE
tmp=$(mktemp -d "$parent/.restore.XXXXXXXX")
trap 'rm -r -- "$tmp"' EXIT
unzip -Z1 "$file" >"$tmp/list"
if grep -Eq '(^/|(^|/)\.\.(/|$)|\\)' "$tmp/list" || unzip -Z -l "$file" | grep -q '^l'; then exit 1; fi
test -z "$(sort "$tmp/list" | uniq -d)"
stage="$tmp/panel"
unzip -q "$file" -d "$stage"
for name in .env images.tar start.sh export.sh docker-compose.yml VERSION menu.sh setup-updates.sh data/admin data/salt data/settings data/current.json data/users.db data/subscription.key data/pki/ca.crt data/pki/ca.key data/pki/server.key data/pki/server.crt data/pki/shared.key data/pki/shared.crt; do test -s "$stage/$name"; done
test "$(sqlite3 -readonly "$stage/data/users.db" 'pragma integrity_check')" = ok
sqlite3 -readonly "$stage/data/users.db" 'select username from users limit 1' >/dev/null
mkdir -p "$stage/tls"
(cd "$stage" && docker compose config -q)
if [ -d "$root" ]; then
  if awk '{print $5}' /proc/self/mountinfo | grep -F "$root" >/dev/null; then
    echo 'Unmount installation first'
    exit 1
  fi
  sh "$root/export.sh"
  (cd "$root" && docker compose down)
  mv "$root" "$tmp.previous"
fi
if mv "$stage" "$root" && sh "$root/start.sh"; then
  rm "$root/images.tar"
  if [ -d "$tmp.previous" ]; then echo "Previous installation retained at $tmp.previous"; fi
  echo "Restore complete."
else
  if [ -d "$root" ]; then
    (cd "$root" && docker compose down) || :
    mv "$root" "$tmp.failed"
  fi
  if [ -d "$tmp.previous" ]; then
    mv "$tmp.previous" "$root"
    (cd "$root" && sh setup-updates.sh && docker compose up -d --pull never)
  fi
  exit 1
fi
