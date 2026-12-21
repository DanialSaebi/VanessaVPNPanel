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

as_root sh -eu -s -- "$@" <<'SCRIPT'
umask 077
origin=$(pwd -P)
cd /
tmp=$(mktemp -d)
cid=''
cleanup() {
  if [ -n "$cid" ]; then docker rm "$cid" >/dev/null || :; fi
  rm -r -- "$tmp"
}
trap cleanup EXIT

root=/opt/VanessaVPNPanel
if [ -f /etc/vanessa-panel.path ]; then root=$(cat /etc/vanessa-panel.path); fi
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
  scheme=https
  if grep -qx SSL_MODE=http "$root/.env"; then scheme=http; fi
  if [ "$port" = 443 ] && [ "$scheme" = https ]; then port=''; else port=":$port"; fi
  path=${path#/}
  printf '  Panel   %s%s://%s%s/%s%s\n' "$teal" "$scheme" "$domain" "$port" "${path:+${path%/}/}" "$reset"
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
  width=$(tput cols 2>/dev/null || echo 80)
  printf '\n%s' "$teal"
  if [ "$width" -ge 60 ]; then
    cat <<'BANNER'
  ██╗   ██╗  ▄▀█ █▄ █ █▀▀ █▀ █▀ ▄▀█   █ █ █▀█ █▄ █
  ╚██╗ ██╔╝  █▀█ █ ▀█ ██▄ ▄█ ▄█ █▀█   ▀▄▀ █▀▀ █ ▀█
   ╚████╔╝   ──────────────────────────────────────
    ╚═══╝      VanessaVPNPanel  ·  SERVER CONSOLE
BANNER
  else
    printf '  ◢◤ VanessaVPNPanel\n'
  fi
  printf '%s  %s──────────────────────────────────────%s\n' "$reset" "$muted" "$reset"
  ready=no
  if [ ! -f "$root/.env" ]; then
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
      status database 'PostgreSQL 18'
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
  printf '\n  1) All   2) Panel   3) OpenVPN   4) HTTPS proxy   5) Database   0) Back\n  Service: '
  read -r service || exit 0
  case "$service" in
    1) set -- ;;
    2) set -- panel ;;
    3) set -- openvpn ;;
    4) set -- edge ;;
    5) set -- database ;;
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

apt_update() {
  if [ "${apt_updated:-}" != yes ]; then
    apt-get -o Acquire::Retries=3 update
    apt_updated=yes
  fi
}

apt_install() {
  apt_update
  DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 --no-remove install -y "$@" </dev/null
}

candidate() {
  LC_ALL=C apt-cache policy "$1" | awk '/Candidate:/ && $2 != "(none)" {print $2}'
}

install_docker() {
  . /etc/os-release
  case "$ID" in
    debian|ubuntu) ;;
    *) echo "Install Docker Engine and Compose v2 for $ID." >&2; exit 1 ;;
  esac
  apt_update
  if [ -n "$(candidate docker-compose-plugin)" ] && [ -n "$(candidate docker-ce)" ]; then
    apt_install docker-ce docker-ce-cli containerd.io docker-compose-plugin
  elif [ -n "$(candidate docker-compose-v2)" ]; then
    apt_install docker.io docker-compose-v2
  elif dpkg --compare-versions "$(candidate docker-compose)" ge 2; then
    apt_install docker.io docker-compose
  else
    # Use Docker’s repository when the distribution lacks Compose v2.
    apt_install ca-certificates curl
    codename=${UBUNTU_CODENAME:-${VERSION_CODENAME:?Missing release codename}}
    repo="https://download.docker.com/linux/$ID"
    install -d -m 0755 /etc/apt/keyrings
    key=/etc/apt/keyrings/vanessa-docker.asc
    curl -fsSL --retry 3 --connect-timeout 15 "$repo/gpg" -o "$key.tmp"
    chmod 0644 "$key.tmp"
    mv "$key.tmp" "$key"
    echo "deb [arch=$(dpkg --print-architecture) signed-by=$key] $repo $codename stable" > /etc/apt/sources.list.d/vanessa-docker.list
    apt_updated=no
    apt_install docker-ce docker-ce-cli containerd.io docker-compose-plugin
  fi
}

ready() {
  command -v curl >/dev/null && command -v unzip >/dev/null && command -v zip >/dev/null && command -v sqlite3 >/dev/null && command -v node >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 18 ? 1 : 0)'
}
bootstrap() {
  if ! ready; then
    [ "$(id -u)" = 0 ] || { echo "Run as root to install server tools." >&2; exit 1; }
    if command -v apt-get >/dev/null; then
      apt_install nodejs zip unzip sqlite3 curl ca-certificates
    elif command -v dnf >/dev/null; then
      dnf -y --setopt=retries=3 install nodejs zip unzip sqlite3 curl ca-certificates
    elif command -v apk >/dev/null; then
      apk add --no-cache nodejs zip unzip sqlite3 curl ca-certificates
    else
      echo "Install Node.js 18+, zip, unzip, sqlite3 and curl." >&2; exit 1
    fi
    ready || { echo "Node.js 18+, zip, unzip, sqlite3 and curl required." >&2; exit 1; }
  fi
  if [ "${1:-}" = install ] && [ "$(id -u)" = 0 ] && command -v apt-get >/dev/null; then
    if [ ! -c /dev/net/tun ]; then
      command -v modprobe >/dev/null || apt_install kmod
      modprobe tun 2>/dev/null || true
      [ -c /dev/net/tun ] || { echo "Enable TUN on this server and rerun sh install.sh." >&2; exit 1; }
    fi
    if ! docker compose version >/dev/null 2>&1; then
      install_docker
    fi
    if ! docker info >/dev/null 2>&1; then
      if [ -d /run/systemd/system ]; then
        systemctl enable --now docker
      else
        service docker start
      fi
      docker info >/dev/null
    fi
  fi
  docker compose version >/dev/null 2>&1 || { echo "Install Docker Engine and Compose v2." >&2; exit 1; }
}

select_version() {
  version=${1#v}
  case "$version" in ''|*[!0-9.]*) echo "Invalid version." >&2; return 1 ;; esac
  printf '%s\n' "$version" | grep -Exq '(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})' || return 1
  if [ "$(printf '%s\n' 2.0.0 "$version" | sort -V | head -1)" != 2.0.0 ]; then
    echo "Self-contained images require v2.0.0 or later. Use an earlier backup to restore older versions." >&2
    return 1
  fi
}

progress() {
  if [ "${VANESSA_PROGRESS:-}" = 1 ]; then printf '%s\n' "$1" >&3; fi
}
bundle() {
  if [ -z "${1:-}" ]; then
    requested=$(latest_release) || { echo "No release metadata. Choose 9 for an exact version." >&2; return 1; }
  else
    requested=$1
  fi
  select_version "$requested"
  image=ghcr.io/danialsaebi/vanessavpnpanel/panel:$version
  progress image
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
  progress bundle
  cid=$(docker create "$image")
  docker cp "$cid:/bundle/." "$tmp/"
  docker rm "$cid" >/dev/null
  cid=''
  [ "$(cat "$tmp/VERSION")" = "$version" ] || { echo "Image version mismatch." >&2; return 1; }
}

deploy() {
  mode=$1
  if [ "$mode" = install ] && [ -e "$root" ]; then
    echo "Directory exists. Resume with sh $root/install.sh or use Update." >&2
    exit 1
  fi
  if [ "$mode" = update ]; then
    cd "$root"
    exec 9<.
    progress check:busy
    flock -n 9 || { echo "Another operation is running." >&2; exit 1; }
  fi
  progress check:bootstrap
  bootstrap install
  bundle "${2:-}"
  if [ "$mode" = install ]; then
    node "$tmp/manage.mjs" install "$root" </dev/tty
  else
    progress check:downgrade
    if [ "$(printf '%s\n' 2.2.0 "$version" | sort -V | head -1)" != 2.2.0 ] &&
      grep -Eq '^(SSL_MODE=(proxy|custom|existing|http)|ACME_PORTS=443)$' .env; then
      echo "This release needs automatic HTTPS on TCP 80. Switch access modes before downgrading." >&2
      exit 1
    fi
    sh "$tmp/update.sh" "$root" </dev/null
  fi
}

action() {
    trap - INT
    tmp=$(mktemp -d)
    trap cleanup EXIT
    case "$choice" in
      '') rm -f "$tmp/latest"; return ;;
      8)
        if [ "$ready" != yes ]; then
          echo "An installed panel and a running Docker daemon are required."
        elif [ ! -f "$root/manage.mjs" ]; then
          echo "Choose 2 to update before resetting the administrator."
        else
          (cd "$root" && flock -n . node manage.mjs reset) || :
        fi
        return ;;
      9)
        echo "Releases: https://github.com/DanialSaebi/VanessaVPNPanel/releases"
        printf '  Version (e.g. 2.2.1, Enter to cancel): '
        read -r selected || exit 0
        [ -n "$selected" ] || return
        mode=install
        if [ -f "$root/.env" ]; then
          mode=update
          echo "VPN sessions will disconnect. Back up before downgrading."
        fi
        printf '  Install selected version? [y/N] '
        read -r answer || exit 0
        case "$answer" in y|Y|yes|YES) deploy "$mode" "$selected"; return ;; esac
        return ;;
      0) return ;;
      6|7) service_action; return ;;
      1) deploy install; return ;;
      2) deploy update; return ;;
      3|4|5)
        tools=$root
        if [ ! -f "$tools/recovery.sh" ] || [ ! -f "$tools/remove.sh" ]; then
          bootstrap install
          bundle
          tools=$tmp
        fi
        if [ "$choice" = 3 ]; then
          sh "$tools/remove.sh"
        else
          sh "$tools/recovery.sh" "$choice"
          if [ "$choice" = 5 ]; then sh "$root/menu.sh" --install-command; fi
        fi
        return ;;
      *) echo "Choose a number from 0 to 9." ;;
    esac
}

menu() {
  trap ':' INT
  while :; do
    dashboard
    read -r choice || { [ -t 0 ] && continue; break; }
    [ "$choice" != 0 ] || break
    set +e
    ( set -e; action )
    set -e
    rm -f "$tmp/latest"
    if [ -f /etc/vanessa-panel.path ]; then root=$(cat /etc/vanessa-panel.path); else root=/opt/VanessaVPNPanel; fi
  done
}

case "${1:-}" in
  --compose)
    bootstrap install
    bundle "$2"
    cd "$origin"
    flock -n . node "$tmp/manage.mjs" connect ;;
  --install|--update)
    mode=${1#--}
    shift
    if [ "$#" -gt 0 ]; then
      [ "$#" = 2 ] && [ "$1" = --version ] || exit 1
      select_version "$2"
    fi
    deploy "$mode" "${2:-}" ;;
  --bootstrap) bootstrap install ;;
  *) menu </dev/tty ;;
esac
SCRIPT
