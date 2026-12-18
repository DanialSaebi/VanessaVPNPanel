#!/bin/sh
set -eu
cd "$(dirname "$0")"
root=/opt/VanessaVPNPanel
if [ -f /etc/vanessa-panel.path ]; then root=$(cat /etc/vanessa-panel.path); fi
if [ "$(pwd -P)" != "$root" ] || [ ! -d /run/systemd/system ]; then
  echo "Web updates require systemd and a registered Compose directory."
  exit 0
fi
install -d -m 755 /usr/local/lib/vanessa
install -m 600 domains.py listeners.py menu.sh releases.py update-worker.py /usr/local/lib/vanessa/
install -d -m 700 /var/lib/vanessa-updates
if [ "$root" = /opt/VanessaVPNPanel ]; then
  rm -f /var/lib/vanessa-updates/custom-path
else
  touch /var/lib/vanessa-updates/custom-path
fi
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
WorkingDirectory=/
ExecStart=/usr/bin/python3 -IB /usr/local/lib/vanessa/update-worker.py
StandardInput=socket
StandardOutput=journal
StandardError=journal
UMask=0077
UNIT
systemctl daemon-reload
systemctl enable --now vanessa-update.socket
systemctl is-active --quiet vanessa-update.socket
test -S /var/lib/vanessa-updates/request.sock
echo "Web updates enabled."
