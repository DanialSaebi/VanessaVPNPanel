#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
if ! [ -x ./xray ]; then
  tmp=$(mktemp -d)
  trap 'rm -r -- "$tmp"' EXIT
  url=https://github.com/XTLS/Xray-core/releases/download/v26.10.31/Xray-linux-64.zip
  for prefix in '' https://ghfast.top/ https://gh-proxy.com/; do
    if curl -fsSL --proto '=https' --connect-timeout 12 --max-time 120 --retry 2 -o "$tmp/xray.zip" "$prefix$url" &&
      echo "e4bd9119f50ae7c41658b1abd0679ae06f98bd864a2907ff33f2f2cf7081b214  $tmp/xray.zip" | sha256sum -c -; then
      unzip -p "$tmp/xray.zip" xray >"$tmp/xray"
      install -m 755 "$tmp/xray" ./xray
      break
    fi
  done
fi
./xray version >/dev/null
sh build/update-iran.sh
