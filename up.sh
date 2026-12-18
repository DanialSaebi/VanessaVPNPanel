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

latest_release() {
  url=https://github.com/DanialSaebi/VanessaVPNPanel/releases/latest
  redirect=$(curl -fsS --max-time 4 -o /dev/null -w '%{redirect_url}' "$url" 2>/dev/null || :)
  case "$redirect" in
    https://github.com/DanialSaebi/VanessaVPNPanel/releases/tag/v*)
      printf '%s\n' "${redirect##*/v}" ;;
    *)
      curl -fsS --max-time 4 https://api.github.com/repos/DanialSaebi/VanessaVPNPanel/releases/latest 2>/dev/null |
        sed -n 's/^[[:space:]]*"tag_name":[[:space:]]*"v\([0-9.]*\)".*/\1/p' | head -n 1 ;;
  esac | grep -Ex '(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)'
}

main() {
  target=/opt/VanessaVPNPanel
  if [ "$#" -gt 0 ] && [ "$1" != --version ]; then target=$1; shift; fi
  cd "$target"
  [ -s data/users.db ] && [ -s data/settings ] && [ -s .env ] && [ -x xray ] || {
    echo "No initialized VanessaVPNPanel installation in $PWD." >&2
    exit 1
  }
  exec 9<.
  flock -n 9 || { echo "Another update is running." >&2; exit 1; }
  if ! command -v git >/dev/null || ! command -v curl >/dev/null; then
    apt-get -o Acquire::Retries=3 update
    DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 --no-remove install -y git curl ca-certificates
  fi
  src=$(mktemp -d)
  trap 'rm -r -- "$src"' EXIT
  if [ "${1:-}" = --version ]; then
    version=${2:-}
    version=${version#v}
    case "$version" in ''|*[!0-9.]*) echo "Invalid version." >&2; exit 1 ;; esac
    printf '%s\n' "$version" | grep -Eq '^[0-9]{1,6}\.[0-9]{1,6}\.[0-9]{1,6}$' || exit 1
    published=$(curl -fsSL --max-time 20 --retry 2 "https://github.com/DanialSaebi/VanessaVPNPanel/releases/download/v$version/VERSION") || {
      echo "Release unavailable." >&2; exit 1
    }
    [ "$published" = "$version" ] || { echo "Invalid release." >&2; exit 1; }
  else
    version=$(latest_release) || { echo "Cannot determine the latest stable release." >&2; exit 1; }
  fi
  echo "Downloading VanessaVPNPanel v$version"
  git clone --depth 1 --branch "v$version" https://github.com/DanialSaebi/VanessaVPNPanel.git "$src"
  [ "$(cat "$src"/VERSION)" = "$version" ] || { echo "Release version mismatch." >&2; exit 1; }
  [ "$(git -C "$src" describe --tags --exact-match)" = "v$version" ] || exit 1
  sh "$src/update.sh" "$PWD"
}

main "$@" </dev/null
SCRIPT
