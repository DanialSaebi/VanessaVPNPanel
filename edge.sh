#!/bin/sh
set -eu
fifo=/tmp/caddy-events
rm -f "$fifo"
mkfifo "$fifo"
awk -v source=HTTPS -f /events.awk <"$fifo" &
logger=$!
caddy run --config /etc/caddy/Caddyfile --adapter caddyfile >"$fifo" 2>&1 &
server=$!
trap 'kill -TERM "$server" 2>/dev/null || true; wait "$server" || true; exit' INT TERM
code=0
wait "$server" || code=$?
wait "$logger" || true
exit "$code"
