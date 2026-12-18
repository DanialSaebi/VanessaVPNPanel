#!/bin/bash
# auth-user-pass-verify (via-file): $1 = file with "username\npassword"
U=$(sed -n '1p' "$1" | tr -d '\r\n')
P=$(sed -n '2p' "$1" | tr -d '\r\n')
echo "$U" | grep -qE '^[a-zA-Z0-9_-]{1,32}$' || exit 1
port=${VPN_PORT:-8443}
[[ "$port" =~ ^(844[3-9]|8450)$ ]] || exit 1
stored=$(psql -XAtq -v ON_ERROR_STOP=1 -U root -d vanessa -c "SELECT pass FROM users WHERE username='$U' AND strpos(','||ports||',', ',$port,')>0") || exit 1
case "$stored" in
  '$6$'*) hash=$(printf '%s\n' "$P" | openssl passwd -6 -stdin -salt "$(echo "$stored" | cut -d'$' -f3)") ;;
  *) hash=$(printf '%s' "$P" | sha256sum | cut -d' ' -f1) ;;
esac
[[ -n "$stored" && "$stored" = "$hash" ]]
