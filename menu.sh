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

root=/opt/VanessaVPNPanel
green='' teal='' blue='' red='' amber='' muted='' reset=''
if [ -t 1 ] && [ "${TERM:-}" != dumb ] && [ -z "${NO_COLOR:-}" ]; then
  green=$(printf '\033[1;92m')
  teal=$(printf '\033[1;96m')
  blue=$(printf '\033[1;94m')
  red=$(printf '\033[1;91m')
  amber=$(printf '\033[1;93m')
  muted=$(printf '\033[90m')
  reset=$(printf '\033[0m')
fi

panel_url() {
  domain=$(sed -n 's/^DOMAIN=//p' "$root/.env")
  port=$(sed -n 's/^PANEL_PORT=//p' "$root/.env")
  path=''
  if [ -f "$root/data/panel_path" ]; then path=$(cat "$root/data/panel_path"); fi
  case "$domain" in ''|*[!a-zA-Z0-9.-]*) return 0 ;; esac
  case "$port" in ''|*[!0-9]*) port=9443 ;; esac
  case "$path" in *[!a-zA-Z0-9_/-]*) return 0 ;; esac
  if [ "$port" = 443 ]; then port=''; else port=":$port"; fi
  path=${path#/}
  printf '  Panel   %shttps://%s%s/%s%s\n' "$teal" "$domain" "$port" "${path:+${path%/}/}" "$reset"
}

status() {
  state=$(awk -v name="$1" '$1 == name {print $2; exit}' "$tmp/states")
  case "$state" in
    running) color=$green ;;
    restarting|paused|created) color=$amber ;;
    '') color=$muted; state='not created' ;;
    *) color=$red ;;
  esac
  printf '  %s●%s %-14s %s%s%s\n' "$color" "$reset" "$2" "$color" "$state" "$reset"
}

dashboard() {
  printf '\n  %s◆  VanessaVPNPanel%s\n' "$teal" "$reset"
  printf '  %s──────────────────────────────────────%s\n' "$muted" "$reset"
  ready=no
  if [ ! -f "$root/compose.yaml" ] || [ ! -f "$root/.env" ]; then
    printf '  %sNot installed · Choose 1 to set up%s\n' "$amber" "$reset"
  else
    panel_url
    if timeout 6 docker ps -a --filter label=com.docker.compose.project=vanessavpnpanel \
        --format '{{.Label "com.docker.compose.service"}} {{.State}}' >"$tmp/states" 2>/dev/null; then
      ready=yes
      status panel 'Panel'
      status openvpn 'OpenVPN'
      status edge 'HTTPS proxy'
    else
      printf '  %sDocker unavailable%s\n' "$amber" "$reset"
    fi
  fi
  printf '  %s──────────────────────────────────────%s\n' "$muted" "$reset"
  printf '  %s1)%s Install         %s4)%s Backup\n' "$blue" "$reset" "$blue" "$reset"
  printf '  %s2)%s Update          %s5)%s Restore\n' "$blue" "$reset" "$blue" "$reset"
  printf '  %s3)%s Uninstall       %s6)%s Restart\n' "$red" "$reset" "$amber" "$reset"
  printf '                     %s7)%s Live logs\n' "$teal" "$reset"
  printf '  %s0)%s Exit\n' "$muted" "$reset"
  printf '\n  %sChoose [0-7]%s · Enter to refresh: ' "$teal" "$reset"
}

service_action() {
  if [ "$ready" != yes ]; then
    echo "An installed panel and a running Docker daemon are required."
    return
  fi
  printf '\n  1) All   2) Panel   3) OpenVPN   4) HTTPS proxy   0) Back\n  Service: '
  read -r service || exit 0
  case "$service" in
    1) set -- ;;
    2) set -- panel ;;
    3) set -- openvpn ;;
    4) set -- edge ;;
    *) return ;;
  esac
  if [ "$choice" = 6 ]; then
    case "$service" in 1|3) printf '  %sVPN sessions will disconnect.%s\n' "$amber" "$reset" ;; esac
    printf '  Restart %s? [y/N] ' "${1:-all services}"
    read -r answer || exit 0
    case "$answer" in
      y|Y|yes|YES)
        (cd "$root" && docker compose restart "$@") || echo "Restart failed." ;;
    esac
  else
    printf '  %sLast 50 lines per service · Ctrl+C to return%s\n' "$teal" "$reset"
    trap ':' INT
    (cd "$root" && exec docker compose logs --tail 50 --follow "$@") || :
    trap - INT
  fi
}

menu() {
  while :; do
    dashboard
    read -r choice || exit 0
    case "$choice" in
      '') continue ;;
      0) exit 0 ;;
      6|7) service_action; continue ;;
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
      *) echo "Choose a number from 0 to 7."; continue ;;
    esac
    fetch "$script"
    sh "$tmp/$script"
    return
  done
}

menu </dev/tty
SCRIPT
