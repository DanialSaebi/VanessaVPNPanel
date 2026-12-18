#!/bin/bash
set -eu
U=${username:-${common_name:-}}
[[ "$U" =~ ^[a-zA-Z0-9_-]{1,32}$ ]] || exit 1
RIP=${untrusted_ip:-}
[[ "$RIP" =~ ^[0-9.]+$ ]] || RIP=""
# Start a timed subscription only if this authenticated connection is allowed.
changed=$(psql -XAtq -v ON_ERROR_STOP=1 -U root -d vanessa -c "
UPDATE users SET
  last_connect=floor(extract(epoch from now()))::bigint, last_ip='$RIP',
  activated_ts=CASE WHEN duration_days>0 AND activated_ts=0 THEN floor(extract(epoch from now()))::bigint ELSE activated_ts END,
  expire_ts=CASE WHEN duration_days>0 AND activated_ts=0 THEN floor(extract(epoch from now()))::bigint+duration_days::bigint*86400 ELSE expire_ts END
WHERE username='$U' AND (expire_ts=0 OR expire_ts>floor(extract(epoch from now()))::bigint)
  AND (vol_limit=0 OR vol_used<vol_limit) RETURNING 1;")
[[ "$changed" == 1 ]]
