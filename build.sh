#!/bin/sh
set -eu
cd "$(dirname "$0")"
version=$(cat VERSION)
registries="${VANESSA_REGISTRIES:-docker.io docker.arvancloud.ir docker-mirror.liara.ir registry.docker.ir}"
build_image() {
  for registry in $registries; do
    for attempt in 1 2; do
      echo "Building $1 via $registry ($attempt/2)"
      if docker build --build-arg "REGISTRY=$registry" -t "$1" -f "$2" .; then return 0; fi
      sleep "$attempt"
    done
  done
  return 1
}
edge_image() {
  digest=sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0
  for registry in $registries; do
    ref="$registry/library/caddy@$digest"
    for attempt in 1 2; do
      if docker image inspect "$ref" >/dev/null 2>&1 || timeout 150 docker pull "$ref"; then
        docker tag "$ref" vanessavpnpanel/edge:2.11.9
        return 0
      fi
      sleep "$attempt"
    done
  done
  return 1
}
build_image "vanessavpnpanel/panel:$version" Panel
if [ "${1:-all}" != panel ]; then
  build_image "vanessavpnpanel/vpn:$version" Dockerfile
  edge_image
fi
