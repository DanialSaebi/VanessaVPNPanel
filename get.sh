#!/bin/sh
set -eu

main() {
  [ "$(id -u)" = 0 ] || { echo "Run as root." >&2; exit 1; }
  [ "$(uname -m)" = x86_64 ] && command -v apt-get >/dev/null || {
    echo "Use an x86_64 Debian or Ubuntu server." >&2
    exit 1
  }
  target=/opt/VanessaVPNPanel
  if [ -e "$target" ]; then
    echo "$target already exists. To resume setup, run sh $target/install.sh" >&2
    exit 1
  fi
  apt-get -o Acquire::Retries=3 update </dev/null
  DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 --no-remove install -y git ca-certificates </dev/null
  git clone --depth 1 https://github.com/DanialSaebi/VanessaVPNPanel.git "$target"
  exec sh "$target/install.sh"
}

main </dev/tty
