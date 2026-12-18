#!/bin/sh
set -eu
cd "$(dirname "$0")/data"
umask 077
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
curl -fsSL --retry 3 --connect-timeout 12 --max-time 90 https://www.ipdeny.com/ipblocks/data/aggregated/ir-aggregated.zone -o "$tmp/iran-ip.txt"
curl -fsSL --retry 3 --connect-timeout 12 --max-time 90 https://github.com/bootmortis/iran-hosted-domains/releases/latest/download/domains.txt -o "$tmp/iran-sites.txt"
(cd "$tmp" && PYTHONPATH=.. python3 -c 'from routing import iran; iran("iran-ip"); iran("iran-sites")')
mv "$tmp"/*.txt .
