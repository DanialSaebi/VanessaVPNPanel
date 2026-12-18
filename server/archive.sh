#!/bin/sh
set -eu
cd /src
archive=/out/transfer.zip
find . -maxdepth 1 -type f \( -name '*.sh' -o -name '*.mjs' -o -name 'VERSION' -o -name 'compose-hashes' -o -name '.env' -o -name 'docker-compose.yml' \) -print | zip -q -1 "$archive" -@
find data tls -type f ! -name postgres.ready ! -name 'users.db*' ! -name 'status*.log' ! -name '*.tmp' ! -name '*.lock' ! -name 'reload' ! -name 'test.json' -print | zip -q -1 "$archive" -@
(cd /out && zip -q -1 "$archive" data/users.db images.tar)
unzip -tq "$archive" >/dev/null
