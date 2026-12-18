#!/bin/sh
# Run before the Python installer or updater.
set -eu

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
    apt_install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  elif [ -n "$(candidate docker-compose-v2)" ] && [ -n "$(candidate docker-buildx)" ]; then
    apt_install docker.io docker-compose-v2 docker-buildx
  elif [ -n "$(candidate docker-buildx)" ] && dpkg --compare-versions "$(candidate docker-compose)" ge 2; then
    apt_install docker.io docker-compose docker-buildx
  else
    # Use Docker’s repository when the distribution lacks Compose v2 or Buildx.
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
    apt_install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
}

ready() {
  command -v curl >/dev/null && command -v python3 >/dev/null &&
    python3 -c 'import sqlite3, sys; sys.exit(sys.version_info < (3,9))' 2>/dev/null
}
if ! ready; then
  [ "$(id -u)" = 0 ] || { echo "Run as root to install Python 3 and curl." >&2; exit 1; }
  if command -v apt-get >/dev/null; then
    apt_install python3 curl ca-certificates
  elif command -v dnf >/dev/null; then
    dnf -y --setopt=retries=3 install python3 curl ca-certificates
  elif command -v apk >/dev/null; then
    apk add --no-cache python3 curl ca-certificates
  else
    echo "Install Python 3.9+ and curl." >&2; exit 1
  fi
  ready || { echo "Python 3.9+ with sqlite3 and curl required." >&2; exit 1; }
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
