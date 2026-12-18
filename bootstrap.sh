#!/bin/sh
# Run before the Python installer or updater.
set -eu
ready() {
  command -v curl >/dev/null && command -v python3 >/dev/null &&
    python3 -c 'import sqlite3, sys; sys.exit(sys.version_info < (3,9))' 2>/dev/null
}
if ! ready; then
  [ "$(id -u)" = 0 ] || { echo "Run as root to install Python 3 and curl." >&2; exit 1; }
  if command -v apt-get >/dev/null; then
    apt-get -o Acquire::Retries=3 update
    DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y python3 curl ca-certificates
  elif command -v dnf >/dev/null; then
    dnf -y --setopt=retries=3 install python3 curl ca-certificates
  elif command -v apk >/dev/null; then
    apk add --no-cache python3 curl ca-certificates
  else
    echo "Install Python 3.9+ and curl." >&2; exit 1
  fi
  ready || { echo "Python 3.9+ with sqlite3 and curl required." >&2; exit 1; }
fi
docker compose version >/dev/null || { echo "Install Docker Engine and Compose v2." >&2; exit 1; }
