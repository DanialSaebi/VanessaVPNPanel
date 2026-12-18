#!/bin/bash
# client-disconnect: account session bytes into the user's quota.
U="${username}"
[ -z "$U" ] && U="${common_name}"
echo "$U" | grep -qE '^[a-zA-Z0-9_-]{1,32}$' || exit 0
RX="${bytes_received:-0}"
TX="${bytes_sent:-0}"
case "$RX$TX" in
  *[!0-9]* | "")
    RX=0
    TX=0
    ;;
esac
psql -XAtq -v ON_ERROR_STOP=1 -U root -d vanessa -c "UPDATE users SET vol_used = vol_used + $RX + $TX, last_disconnect=$(date +%s) WHERE username='$U';" 2>/dev/null
exit 0
