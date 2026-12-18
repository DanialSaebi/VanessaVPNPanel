#!/bin/sh
set -eu
apk_install() {
  for mirror in https://dl-cdn.alpinelinux.org/alpine https://mirror.arvancloud.ir/alpine https://mirror.yandex.ru/mirrors/alpine; do
    sed -E "s|https?://[^/]+/alpine|$mirror|" /etc/apk/repositories >/tmp/repositories
    for attempt in 1 2; do
      if timeout 100 apk --repositories-file /tmp/repositories add --no-cache "$@"; then
        rm -f /tmp/repositories
        return 0
      fi
      sleep "$attempt"
    done
  done
  return 1
}
if [ "$1" = compiler ]; then
  apk_install g++ libpq-dev openssl-dev
else
  apk_install openvpn iptables iproute2 bash gawk libpq openssl curl tzdata zip unzip
fi
