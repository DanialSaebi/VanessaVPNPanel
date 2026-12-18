#!/bin/sh
# VanessaVPNPanel managed command
set -eu

if [ "${1:-}" = --install-command ]; then
  dest=/usr/local/bin/vanessa
  if [ "$(id -u)" != 0 ]; then
    echo "Run as root to install the vanessa command." >&2
    exit 1
  fi
  if [ -e "$dest" ] || [ -L "$dest" ]; then
    if [ -L "$dest" ] || [ ! -f "$dest" ] || [ "$(head -n 2 "$dest")" != "$(head -n 2 "$0")" ]; then
      echo "Keeping existing $dest. Use the online menu instead." >&2
      exit 0
    fi
  fi
  umask 022
  mkdir -p /usr/local/bin
  tmp=$(mktemp /usr/local/bin/.vanessa.XXXXXXXX)
  trap 'rm -f -- "$tmp"' EXIT
  install -m 755 "$0" "$tmp"
  mv -T "$tmp" "$dest"
  echo "Open the management menu with: vanessa"
  exit 0
fi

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
          fetch menu.sh
          fetch bootstrap.sh
          sh "$tmp/bootstrap.sh" install
        fi
        python3 -I "$tmp/recovery.py" "$choice"
        if [ "$choice" = 5 ]; then sh "$tmp/menu.sh" --install-command; fi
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
