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
install -m 600 update-errors.mjs access.mjs certificates.mjs network.mjs menu.sh control.mjs /usr/local/lib/vanessa/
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
ExecStart=/usr/bin/node /usr/local/lib/vanessa/control.mjs
StandardInput=socket
StandardOutput=journal
StandardError=journal
UMask=0077
UNIT
cat >/etc/systemd/system/vanessa-cert.service <<'UNIT'
[Unit]
Description=Reload renewed VanessaVPNPanel certificates
[Service]
Type=oneshot
ExecStart=/usr/bin/node /usr/local/lib/vanessa/control.mjs sync
UMask=0077
UNIT
cat >/etc/systemd/system/vanessa-cert.timer <<'UNIT'
[Unit]
Description=Check VanessaVPNPanel certificate renewal
[Timer]
OnBootSec=5min
OnUnitActiveSec=15min
[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload
systemctl enable --now vanessa-cert.timer
systemctl enable --now vanessa-update.socket
systemctl is-active --quiet vanessa-update.socket
test -S /var/lib/vanessa-updates/request.sock
echo "Web updates enabled."
