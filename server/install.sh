#!/bin/sh
set -eu
cd "$(dirname "$0")"
sh bootstrap.sh install
exec node manage.mjs install "$PWD"
