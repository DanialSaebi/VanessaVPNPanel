#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:-write}" in
  check)
    js=--check
    native='--dry-run --Werror'
    shell=-d
    ;;
  write)
    js=--write
    native=-i
    shell=-w
    ;;
  *) exit 2 ;;
esac
prettier "$js" 'panel/**/*.{mjs,js,html,css}' '{server,shared,tests}/*.mjs' .github/workflows/release.yml data/inbounds.json package.json
clang-format $native gateway/native/*.cpp gateway/native/*.hpp
shfmt "$shell" -i 2 -ci ./*.sh build/*.sh server/*.sh gateway/*/*.sh
