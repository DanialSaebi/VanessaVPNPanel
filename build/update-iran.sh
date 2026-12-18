#!/bin/sh
set -eu
umask 077
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root/data"
tmp=$(mktemp -d .iran.XXXXXXXX)
trap 'rm -r -- "$tmp"' EXIT
curl -fsSL --retry 3 --connect-timeout 12 --max-time 90 https://www.ipdeny.com/ipblocks/data/aggregated/ir-aggregated.zone -o "$tmp/iran-ip.txt"
curl -fsSL --retry 3 --connect-timeout 12 --max-time 90 https://github.com/bootmortis/iran-hosted-domains/releases/latest/download/domains.txt -o "$tmp/iran-sites.txt"
node --input-type=module - "$root" "$tmp" <<'JS'
const {iran}=await import(process.argv[2]+"/panel/domain/routing.mjs");
for(const key of ["iran-ip","iran-sites"])iran(key,process.argv[3]);
JS
mv "$tmp/iran-ip.txt" "$tmp/iran-sites.txt" .
echo "Iran IP and domain lists updated."
