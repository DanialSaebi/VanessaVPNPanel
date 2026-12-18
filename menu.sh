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

versions() {
  if [ ! -f "$tmp/latest" ]; then
    latest_release >"$tmp/latest" || :
  fi
  latest=$(cat "$tmp/latest")
  current=''
  if [ -f "$root/VERSION" ]; then
    current=$(grep -Ex '(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)' "$root/VERSION" | head -n 1)
  fi
  printf '  Installed   %s%s%s   GitHub   %s%s%s\n' "$teal" "${current:-unknown}" "$reset" "$teal" "${latest:-offline}" "$reset"
  if [ -z "$latest" ]; then
    printf '  %sUpdate check unavailable%s\n' "$amber" "$reset"
  elif [ -z "$current" ]; then
    printf '  %sVersion unknown · Choose 2 to update%s\n' "$amber" "$reset"
  elif [ "$current" = "$latest" ]; then
    printf '  %s✓ Up to date%s\n' "$green" "$reset"
  elif [ "$(printf '%s\n' "$current" "$latest" | sort -V | tail -n 1)" = "$current" ]; then
    printf '  %sInstalled version is newer%s\n' "$teal" "$reset"
  else
    printf '  %s↑ Update available · Choose 2%s\n' "$amber" "$reset"
  fi
}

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
    versions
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
  printf '  %s1)%s Install         %s5)%s Restore\n' "$blue" "$reset" "$blue" "$reset"
  printf '  %s2)%s Update          %s6)%s Restart\n' "$blue" "$reset" "$amber" "$reset"
  printf '  %s3)%s Uninstall       %s7)%s Live logs\n' "$red" "$reset" "$teal" "$reset"
  printf '  %s4)%s Backup          %s8)%s Reset admin\n' "$blue" "$reset" "$amber" "$reset"
  printf '  %s0)%s Exit            %s9)%s Select version\n' "$muted" "$reset" "$teal" "$reset"
  printf '\n  %sChoose [0-9]%s · Enter to refresh: ' "$teal" "$reset"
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
      '') rm -f "$tmp/latest"; continue ;;
      8)
        if [ "$ready" != yes ]; then
          echo "An installed panel and a running Docker daemon are required."
        elif [ ! -f "$root/admin_auth.py" ]; then
          echo "Choose 2 to update before resetting the administrator."
        else
          (cd "$root" && python3 -I admin_auth.py) || :
        fi
        continue ;;
      9)
        echo "Releases: https://github.com/DanialSaebi/VanessaVPNPanel/releases"
        printf '  Version (e.g. 1.8.0, Enter to cancel): '
        read -r selected || exit 0
        [ -n "$selected" ] || continue
        script=get.sh
        if [ -f "$root/.env" ]; then
          script=up.sh
          echo "VPN sessions will disconnect. Back up before downgrading."
        fi
        printf '  Install selected version? [y/N] '
        read -r answer || exit 0
        case "$answer" in y|Y|yes|YES) fetch "$script"; sh "$tmp/$script" --version "$selected"; return ;; esac
        continue ;;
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
      *) echo "Choose a number from 0 to 9."; continue ;;
    esac
    fetch "$script"
    sh "$tmp/$script"
    return
  done
}

menu </dev/tty
SCRIPT
