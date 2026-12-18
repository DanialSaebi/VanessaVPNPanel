#!/bin/sh
set -eu
cd "$(dirname "$0")"
sh bootstrap.sh install
exec python3 install.py
