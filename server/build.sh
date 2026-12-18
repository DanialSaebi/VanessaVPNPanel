#!/bin/sh
# Prepare the exact images from docker-compose.yml, including offline docker load imports.
set -eu
cd "$(dirname "$0")"
images=$(DOMAIN=localhost docker compose -f docker-compose.yml config --images)
for image in $images; do
  docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
done
