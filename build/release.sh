#!/bin/sh
# Publish reviewed changes from main. GitHub Actions builds the tagged release.
set -eu
cd "$(dirname "$0")/.."
fail() { echo "$1" >&2; exit 1; }
[ "$#" = 2 ] && [ -n "$2" ] || fail 'Usage: sh build/release.sh 2.1.1 "Summary of changes"'
version=${1#v}
printf '%s\n' "$version" | grep -Exq '(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})' || fail "Invalid version"
case "$version" in *[!0-9.]*) fail "Invalid version" ;; esac
[ "$(git branch --show-current)" = main ] || fail "Switch to main first"
git diff --quiet || fail "Review and stage all tracked changes first"
git fetch origin main --tags
git merge-base --is-ancestor origin/main HEAD || fail "Integrate origin/main first"
old=$(git show HEAD:VERSION)
tag=v$version
[ "$old" != "$version" ] && [ "$(printf '%s\n' "$old" "$version" | sort -V | head -1)" = "$old" ] || fail "Choose a version newer than $old"
[ -z "$(git tag -l "$tag")" ] || fail "Tag already exists"
if git diff --cached --quiet && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ]; then
  fail "Stage your changes with git add first"
fi
git diff --cached --check
npm test
# Only trust a previous Compose file from its published tag.
git cat-file -e "v$old:docker-compose.yml"
hash=$(git show "v$old:docker-compose.yml" | sha256sum | cut -d' ' -f1)
grep -qxF "$hash" server/compose-hashes || printf '%s\n' "$hash" >>server/compose-hashes
printf '%s\n' "$version" >VERSION
sed -i "s|vanessavpnpanel/panel:[0-9.]*|vanessavpnpanel/panel:$version|g" docker-compose.yml README.md README.fa.md
sed -i "s/^version=[0-9.]*$/version=$version/" get.sh up.sh
sed -i "s/Version (e.g. [0-9.]*,/Version (e.g. $version,/" menu.sh
if git diff --cached --quiet -- RELEASE_NOTES.md; then
  printf '## VanessaVPNPanel %s\n\n%s\n' "$version" "$2" >RELEASE_NOTES.md
fi
git add VERSION docker-compose.yml server/compose-hashes README.md README.fa.md get.sh up.sh menu.sh RELEASE_NOTES.md
git diff --cached --check
git commit -m "Release $tag" -m "$2"
git tag -a "$tag" -m "VanessaVPNPanel $tag"
git push --atomic origin main "refs/tags/$tag"
echo "Follow the build at https://github.com/DanialSaebi/VanessaVPNPanel/actions"
