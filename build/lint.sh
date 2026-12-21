#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
for file in panel/*.mjs panel/*/*.mjs shared/*.mjs server/*.mjs tests/*.mjs panel/web/*.js; do
  node --check "$file"
done
for file in ./*.sh build/*.sh server/*.sh gateway/proxy/*.sh; do
  sh -n "$file"
done
bash -n gateway/openvpn/entrypoint.sh
cat panel/web/version.js panel/web/operations.js panel/web/management.js panel/web/outbounds.js panel/web/updates.js panel/web/network.js panel/web/ssl.js panel/web/console.js panel/web/workspace.js panel/web/index.js | node --check
