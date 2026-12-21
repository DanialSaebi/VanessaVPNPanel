#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
available=$(df -Pk .. | awk 'END{print $4}')
need=$(docker image inspect --format '{{.Size}}' $(docker compose config --images | sort -u) | awk '{n+=$1} END{print int(n/1024)+65536}')
test "$available" -gt "$need" || {
  echo "Insufficient free space for backup." >&2
  exit 1
}
file="$(dirname "$PWD")/VanessaVPNPanel-$(date +%Y%m%d-%H%M%S).zip"
test ! -e "$file"
tmp=$(mktemp -d)
trap 'rm -r -- "$tmp"' EXIT
mkdir "$tmp/data"
docker compose exec -T panel node --disable-warning=ExperimentalWarning /panel/main.mjs snapshot >"$tmp/data/users.db"
test -s "$tmp/data/users.db"
docker image save -o "$tmp/images.tar" $(docker compose config --images | sort -u)
archive=$tmp/transfer.zip
image=$(docker inspect --format "{{.Image}}" "$(docker compose ps -q panel)")
docker run --rm --network none -v "$PWD:/src:ro" -v "$tmp:/out" "$image" sh /bundle/archive.sh
install -m 600 "$archive" "$file"
echo "$file"
