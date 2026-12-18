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
prebuilt() {
  local_image="vanessavpnpanel/$1:$version"
  remote="ghcr.io/danialsaebi/$local_image"
  if timeout 150 docker pull "$remote" 2>/dev/null; then
    docker tag "$remote" "$local_image" || return 1
    docker image rm "$remote" >/dev/null 2>&1 || :
    return 0
  fi
  echo "Trying GitHub release archive for $local_image"
  (
    archive="$1-amd64.tar.gz"
    url="https://github.com/DanialSaebi/VanessaVPNPanel/releases/download/v$version"
    dir=$(mktemp -d) || exit 1
    trap 'rm -r -- "$dir"' EXIT
    cd "$dir" || exit 1
    curl -fsSL --retry 2 --connect-timeout 10 --max-time 30 "$url/SHA256SUMS" -o sums &&
      grep -E "^[a-f0-9]{64}  $1-amd64[.]tar[.]gz$" sums >selected &&
      curl -fsSL --retry 2 --connect-timeout 10 --max-time 240 "$url/$archive" -o "$archive" &&
      sha256sum -c selected && docker load -i "$archive" && docker image inspect "$local_image" >/dev/null
  )
}
prepare() {
  if [ "${VANESSA_BUILD_LOCAL:-0}" != 1 ] && prebuilt "$1"; then return 0; fi
  build_image "vanessavpnpanel/$1:$version" "$2"
}
prepare panel Panel
if [ "${1:-all}" != panel ]; then
  prepare vpn Dockerfile
  edge_image
fi
