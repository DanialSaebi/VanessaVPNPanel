#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
file="$(dirname "$PWD")/VanessaVPNPanel-$(date +%Y%m%d-%H%M%S).zip"
[ ! -e "$file" ] || {
  echo "Backup already exists. Retry in a second." >&2
  exit 1
}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
docker compose exec -T panel python -m panel.infrastructure.database snapshot >"$tmp/users.db"
docker image save -o "$tmp/images.tar" $(docker compose config --images | sort -u)
panel=$(docker compose ps -q panel)
image=$(docker inspect --format '{{.Image}}' "$panel")
docker run --rm --network none -v "$PWD:/src:ro" -v "$tmp:/out" "$image" python /src/archive.py
install -m 600 "$tmp/transfer.zip" "$file"
echo "$file"
