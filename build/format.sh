#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mode=${1:-write}
case "$mode" in
  check)
    js=--check
    py=--check
    shell=-d
    ;;
  write)
    js=--write
    py=
    shell=-w
    ;;
  *)
    echo "Use check or write." >&2
    exit 2
    ;;
esac
ruff check panel server shared build tests
ruff format ${py:+"$py"} panel server shared build tests
prettier "$js" 'panel/web/*.{js,html,css}' .github/workflows/release.yml data/inbounds.json
shfmt "$shell" -i 2 -ci ./*.sh build/*.sh server/*.sh gateway/*/*.sh gateway/openvpn/scripts/*.sh
