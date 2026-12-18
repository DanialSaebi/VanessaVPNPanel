#!/bin/bash
set -Eeo pipefail
notice() { printf '%s | %s | Gateway | %s\n' "$(date '+%F %T')" "$1" "$2"; }
trap 'notice ERROR "Initialization failed at line $LINENO"' ERR
umask 077
mkdir -p /data/pki /data/clients

# ---------- PKI (generated once, persisted in /data) ----------
if [ ! -f /data/pki/ca.crt ]; then
  notice INFO "Creating certificate authority"
  openssl req -x509 -newkey rsa:2048 -nodes \
    -keyout /data/pki/ca.key -out /data/pki/ca.crt \
    -days 7305 -subj "/CN=VPN-CA" \
    -addext "basicConstraints=critical,CA:TRUE" 2>/dev/null
elif ! openssl x509 -in /data/pki/ca.crt -checkend $((4384 * 86400)) -noout >/dev/null; then
  # Keep the trust anchor's key and subject for already distributed profiles.
  openssl x509 -in /data/pki/ca.crt -signkey /data/pki/ca.key -days 7305 -out /data/pki/ca.new
  mv /data/pki/ca.new /data/pki/ca.crt
fi

if [ ! -f /data/pki/server.crt ]; then
  notice INFO "Creating server certificate"
  openssl genrsa -out /data/pki/server.key 2048 2>/dev/null
  cat >/tmp/server-csr.cnf <<'EOF'
[req]
distinguished_name = dn
req_extensions = ext
prompt = no
[dn]
CN = vpn.internal
[ext]
basicConstraints = CA:FALSE
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth
subjectAltName = DNS:vpn.internal
EOF
  openssl req -new -batch -out /tmp/server.csr -key /data/pki/server.key -config /tmp/server-csr.cnf 2>/dev/null
  openssl x509 -req -in /tmp/server.csr -CA /data/pki/ca.crt -CAkey /data/pki/ca.key \
    -CAcreateserial -out /data/pki/server.crt -days 4383 \
    -extfile /tmp/server-csr.cnf -extensions ext 2>/dev/null
  rm -f /tmp/server.csr /tmp/server-csr.cnf
fi

cd /data/pki
if [ ! -f shared.key ]; then
  openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:prime256v1 -out shared.key
fi
if [ ! -f shared.crt ]; then
  openssl req -new -key shared.key -subj /CN=VanessaVPN-client \
    -addext basicConstraints=critical,CA:FALSE -addext keyUsage=critical,digitalSignature \
    -addext extendedKeyUsage=clientAuth |
    openssl x509 -req -copy_extensions copy -CA ca.crt -CAkey ca.key -days 4383 -out shared.new 2>/dev/null
  mv shared.new shared.crt
fi

# Renew short-lived installations without changing keys or certificate purposes.
for name in server shared; do
  if ! openssl x509 -in "$name.crt" -checkend $((3653 * 86400)) -noout >/dev/null; then
    openssl x509 -in "$name.crt" -x509toreq -signkey "$name.key" -copy_extensions copy |
      openssl x509 -req -copy_extensions copy -CA ca.crt -CAkey ca.key -days 4383 -out "$name.new" 2>/dev/null
    mv "$name.new" "$name.crt"
  fi
done
openssl verify -CAfile ca.crt -purpose sslserver server.crt >/dev/null
openssl verify -CAfile ca.crt -purpose sslclient shared.crt >/dev/null
cd - >/dev/null
chmod 600 /data/pki/*.key 2>/dev/null || true

# ---------- kernel / tproxy plumbing ----------
sysctl -w net.ipv4.ip_forward=1 >/dev/null 2>&1 || true
notice INFO "Certificates verified"
ip rule add fwmark 0x1/0x1 lookup 100 2>/dev/null || true
ip route add local 0.0.0.0/0 dev lo table 100 2>/dev/null || true

iptables -t mangle -N OVPNKILL 2>/dev/null || true
iptables -t mangle -C PREROUTING -j OVPNKILL 2>/dev/null || iptables -t mangle -I PREROUTING 1 -j OVPNKILL

umask 077
until test -s /data/current.json; do sleep 1; done
iptables -P FORWARD DROP
iptables -A INPUT ! -i tun+ -p tcp --dport 12345 -j DROP
iptables -A INPUT ! -i tun+ -p udp --dport 12346 -j DROP
for pair in tcp:12345 udp:12346; do
  iptables -t mangle -A PREROUTING -i tun+ -p "${pair%:*}" -j TPROXY --tproxy-mark 0x1/0x1 --on-port "${pair#*:}"
done
iptables -A INPUT -i tun+ -m mark ! --mark 1 -j DROP
exec /opt/vpn supervise
