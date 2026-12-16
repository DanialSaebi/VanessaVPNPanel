#!/bin/bash
set -eu
U=${username:-${common_name:-}}
[[ "$U" =~ ^[a-zA-Z0-9_-]{1,32}$ ]] || exit 1
RIP=${untrusted_ip:-}
[[ "$RIP" =~ ^[0-9.]+$ ]] || RIP=""
# Start a timed subscription only if this authenticated connection is allowed.
changed=$(sqlite3 -bail -cmd '.timeout 3000' /data/users.db "
UPDATE users SET
  last_connect=unixepoch(), last_ip='$RIP',
  activated_ts=CASE WHEN duration_days>0 AND activated_ts=0 THEN unixepoch() ELSE activated_ts END,
  expire_ts=CASE WHEN duration_days>0 AND activated_ts=0 THEN unixepoch()+duration_days*86400 ELSE expire_ts END
WHERE username='$U' AND (expire_ts=0 OR expire_ts>unixepoch())
  AND (vol_limit=0 OR vol_used<vol_limit);
SELECT changes();")
[[ "$changed" == 1 ]]
