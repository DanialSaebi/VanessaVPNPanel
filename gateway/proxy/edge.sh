#!/bin/sh
set -eu
config=/tmp/Caddyfile
node --input-type=module -e 'import {caddy} from "/shared/access.mjs";process.stdout.write(caddy(process.env))' >"$config"
if [ "${1:-}" = validate ]; then
  exec caddy validate --config "$config" --adapter caddyfile
fi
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
