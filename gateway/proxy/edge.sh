#!/bin/sh
set -eu
config=/tmp/Caddyfile
cp /etc/caddy/Caddyfile "$config"
for host in $(printf '%s' "${SUB_DOMAINS:-}" | tr ',' ' '); do
  case "$host" in *[!a-zA-Z0-9.-]* | "$DOMAIN") continue ;; esac
  cat >>"$config" <<EOF

https://$host:9443 {
  tls {
    issuer acme {
      disable_tlsalpn_challenge
    }
  }
  @subscription path /host-activity /sub/* /assets/version.js /assets/account.css /assets/account.js /favicon.svg
  reverse_proxy @subscription panel:8080
  respond 404
}
EOF
done
fifo=/tmp/caddy-events
rm -f "$fifo"
mkfifo "$fifo"
awk -v source=HTTPS -f /events.awk <"$fifo" &
logger=$!
caddy run --config "$config" --adapter caddyfile >"$fifo" 2>&1 &
server=$!
trap 'kill -TERM "$server" 2>/dev/null || true; wait "$server" || true; exit' INT TERM
code=0
wait "$server" || code=$?
wait "$logger" || true
exit "$code"
