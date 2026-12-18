#!/bin/sh
set -eu
cd "$(dirname "$0")"
sh bootstrap.sh
exec python3 install.py
