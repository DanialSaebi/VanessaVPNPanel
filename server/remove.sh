#!/bin/sh
set -eu
[ "$(id -u)" = 0 ] || exec sudo -H sh "$0"
cd /
root=/opt/VanessaVPNPanel
registry=/etc/vanessa-panel.path
if [ -f "$registry" ]; then root=$(cat "$registry"); fi
test "$(realpath "$root")" = "$root" && test "$root" != / || exit 1
test ! -L "$root/docker-compose.yml"
grep -qx 'name: vanessavpnpanel' "$root/docker-compose.yml"
test -f "$root/data/users.db" || test -f "$root/data/postgres.ready"
exec 9<"$root"
flock -n 9
set --
for p in "$HOME"/vanessa-backup.???????? "$HOME"/vanessa-panel-backup.????????; do
  if [ ! -L "$p" ] && [ -f "$p/users.db" ] && [ -f "$p/settings" ]; then set -- "$@" "$p"; fi
done
for p in "$(dirname "$root")"/VanessaVPNPanel-????????-??????.zip; do
  if [ ! -L "$p" ] && [ -f "$p" ] && unzip -Z1 "$p" | grep -qx 'data/users.db' && unzip -Z1 "$p" | grep -qx images.tar; then set -- "$@" "$p"; fi
done
if [ "$#" -gt 0 ]; then
  printf 'Backup: %s\n' "$@"
  printf 'Also delete listed backups? [y/N] '
  read -r answer </dev/tty
  case "$answer" in y | Y | yes | YES) ;; *) set -- ;; esac
fi
for p in "$root" "$@"; do
  if awk '{print $5}' /proc/self/mountinfo | grep -F "$p" >/dev/null; then
    echo "Unmount $p first."
    exit 1
  fi
done
printf 'Permanently remove %s, users, settings and %s backups? [y/N] ' "$root" "$#"
read -r answer </dev/tty
case "$answer" in y | Y | yes | YES) ;; *) exit 0 ;; esac
(cd "$root" && docker compose down -v --remove-orphans)
unit=/etc/systemd/system/vanessa-update.socket
if [ -f "$unit" ] && grep -q 'VanessaVPNPanel release requests' "$unit"; then
  systemctl disable --now vanessa-update.socket
  systemctl disable --now vanessa-cert.timer || :
  rm -f /etc/systemd/system/vanessa-cert.service /etc/systemd/system/vanessa-cert.timer /usr/local/lib/vanessa/access.mjs /usr/local/lib/vanessa/certificates.mjs /var/lib/vanessa-updates/domains
  rm -f "$unit" /etc/systemd/system/vanessa-update@.service
  systemctl daemon-reload
  rm -f /usr/local/lib/vanessa/update-errors.mjs /usr/local/lib/vanessa/network.mjs /usr/local/lib/vanessa/control.mjs /usr/local/lib/vanessa/menu.sh
  rm -f /var/lib/vanessa-updates/lock /var/lib/vanessa-updates/status /var/lib/vanessa-updates/custom-path
fi
if [ -f /usr/local/bin/vanessa ] && grep -q '^# VanessaVPNPanel managed command' /usr/local/bin/vanessa; then rm /usr/local/bin/vanessa; fi
docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -E '^(ghcr.io/danialsaebi/)?vanessavpnpanel/(panel|vpn|edge):[a-zA-Z0-9._-]+$' | while read -r image; do docker image rm "$image" || :; done
rm -r -- "$root" "$@"
rm -f "$registry"
echo 'VanessaVPNPanel removed.'
