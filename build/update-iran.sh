#!/bin/sh
set -eu
umask 077
root=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
cd "$root/data"
tmp=$(mktemp -d .iran.XXXXXXXX)
trap 'rm -r -- "$tmp"' EXIT
curl -fsSL --retry 3 --connect-timeout 12 --max-time 90 https://www.ipdeny.com/ipblocks/data/aggregated/ir-aggregated.zone -o "$tmp/iran-ip.txt"
curl -fsSL --retry 3 --connect-timeout 12 --max-time 90 https://github.com/bootmortis/iran-hosted-domains/releases/latest/download/domains.txt -o "$tmp/iran-sites.txt"
python3 -I - "$root" "$tmp" <<'PY'
import sys
from pathlib import Path

sys.path.insert(0, sys.argv[1])
from panel.domain.routing import iran

directory = Path(sys.argv[2])
for kind in ("iran-ip", "iran-sites"):
    try:
        iran(kind, directory)
    except (OSError, ValueError):
        sys.exit(f"Invalid {kind} list. Existing lists kept.")
PY
mv "$tmp/iran-ip.txt" "$tmp/iran-sites.txt" .
echo "Iran IP and domain lists updated."
