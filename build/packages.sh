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
if [ "$1" = panel ]; then
  apk_install openssl
  for index in https://pypi.org/simple https://mirror-pypi.runflare.com/simple https://mirrors.aliyun.com/pypi/simple; do
    if python -m pip install --retries 2 --timeout 15 --disable-pip-version-check --no-cache-dir \
      --index-url "$index" --only-binary=:all: --require-hashes -r /tmp/requirements.txt; then exit 0; fi
  done
  exit 1
fi
apk_install openvpn iptables iproute2 bash gawk postgresql18-client openssl
