#!/bin/sh
set -eu
cd "$(dirname "$0")"
umask 077
chmod 700 . data tls
chmod 600 .env data/admin data/settings data/current.json data/users.db data/pki/*.key
chmod 755 xray
sh setup-updates.sh
if [ -f images.tar ]; then
 docker load -i images.tar
 docker compose up -d --no-build --pull never
else
 sh build.sh
 docker compose up -d --no-build --pull never
fi
