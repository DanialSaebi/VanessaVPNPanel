#!/bin/sh
set -eu
# Compatibility entry point for older one-line commands.
if [ "$(id -u)" != 0 ]; then
  command -v sudo >/dev/null || {
    echo "Use root or sudo." >&2
    exit 1
  }
  set -- sudo -H -- sh -eu -s -- "$@"
else
  set -- sh -eu -s -- "$@"
fi
"$@" <<'SCRIPT'
if [ -x /usr/local/bin/vanessa ] && grep -q '^deploy() {' /usr/local/bin/vanessa; then
  exec /usr/local/bin/vanessa --install "$@"
fi
command -v docker >/dev/null || { echo "Run the VanessaVPNPanel server menu to install Docker first." >&2; exit 1; }
version=1.12.1
if [ "${1:-}" = --version ]; then version=${2#v}; fi
case "$version" in *[!0-9.]*|'') exit 1 ;; esac
image=ghcr.io/danialsaebi/vanessavpnpanel/panel:$version
docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image" </dev/null
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
docker run --rm --network none --entrypoint cat "$image" /bundle/menu.sh >"$tmp/menu.sh"
sh "$tmp/menu.sh" --install "$@"
SCRIPT
