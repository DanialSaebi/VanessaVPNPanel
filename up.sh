#!/bin/sh
set -eu

as_root() {
  if [ "$(id -u)" = 0 ]; then
    exec "$@"
  fi
  command -v sudo >/dev/null || {
    echo "Administrator access required. Log in as root or use an account with sudo." >&2
    exit 1
  }
  exec sudo -H -- "$@"
}

as_root sh -eu -s -- "$@" <<'SCRIPT'
umask 077

main() {
  target=${1:-/opt/VanessaVPNPanel}
  cd "$target"
  [ -s data/users.db ] && [ -s data/settings ] && [ -s .env ] && [ -x xray ] || {
    echo "No initialized VanessaVPNPanel installation in $PWD." >&2
    exit 1
  }
  exec 9<.
  flock -n 9 || { echo "Another update is running." >&2; exit 1; }
  if ! command -v git >/dev/null; then
    apt-get -o Acquire::Retries=3 update
    DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 --no-remove install -y git ca-certificates
  fi
  src=$(mktemp -d)
  trap 'rm -r -- "$src"' EXIT
  git clone --depth 1 --branch main https://github.com/DanialSaebi/VanessaVPNPanel.git "$src"
  sh "$src/update.sh" "$PWD"
}

main "$@" </dev/null
SCRIPT
