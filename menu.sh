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

as_root sh -eu -s <<'SCRIPT'
umask 077
cd /
base=https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/refs/heads/main
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT

fetch() {
  curl -fsSL --retry 3 --connect-timeout 15 "$base/$1" -o "$tmp/$1"
}

menu() {
  while :; do
    printf '\n  VanessaVPNPanel\n\n  1) Install\n  2) Update\n  3) Uninstall\n  4) Backup\n  5) Restore\n  0) Exit\n\nChoose [0-5]: '
    read -r choice || exit 0
    case "$choice" in
      0) exit 0 ;;
      1) script=get.sh ;;
      2) script=up.sh ;;
      3) script=remove.sh ;;
      4|5)
        fetch recovery.py
        if [ "$choice" = 5 ]; then
          fetch bootstrap.sh
          sh "$tmp/bootstrap.sh" install
        fi
        python3 -I "$tmp/recovery.py" "$choice"
        return ;;
      *) echo "Choose a number from 0 to 5."; continue ;;
    esac
    fetch "$script"
    sh "$tmp/$script"
    return
  done
}

menu </dev/tty
SCRIPT
