#!/bin/sh
set -eu
cd "$(dirname "$0")"
if [ "$PWD" != /opt/VanessaVPNPanel ] || [ ! -d /run/systemd/system ]; then
  echo "Web updates require systemd and the default installation directory."
  exit 0
fi
install -d -m 755 /usr/local/lib/vanessa
install -m 600 menu.sh releases.py update-worker.py /usr/local/lib/vanessa/
install -d -m 700 /var/lib/vanessa-updates
cat >/etc/systemd/system/vanessa-update.socket <<'UNIT'
[Unit]
Description=VanessaVPNPanel release requests
Before=docker.service

[Socket]
ListenStream=/var/lib/vanessa-updates/request.sock
SocketMode=0600
Accept=yes
RemoveOnStop=yes

[Install]
WantedBy=sockets.target
UNIT
cat >/etc/systemd/system/vanessa-update@.service <<'UNIT'
[Unit]
Description=Install a VanessaVPNPanel release

[Service]
WorkingDirectory=/opt/VanessaVPNPanel
ExecStart=/usr/bin/python3 -IB /usr/local/lib/vanessa/update-worker.py
StandardInput=socket
StandardOutput=journal
StandardError=journal
UMask=0077
UNIT
systemctl daemon-reload
systemctl enable --now vanessa-update.socket
