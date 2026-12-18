"""OpenVPN control, status and profile generation."""

import logging
import re
import socket
import time
from pathlib import Path

from panel.domain.routing import check, settings
from shared import listeners

log = logging.getLogger("panel")


def manage(cmd):
    for port in settings()["inbounds"]:
        try:
            with socket.socket(socket.AF_UNIX) as sock:
                sock.settimeout(1)
                sock.connect(f"control-{port}.sock")
                sock.sendall((cmd + "\nquit\n").encode())
                sock.makefile().read()
        except OSError:
            log.warning(
                "VPN control socket unavailable on port %s",
                port if re.fullmatch(r"[0-9]{4}", port) else "unknown",
            )


def live():
    rows = {}
    healthy = True
    for port in settings()["inbounds"]:
        try:
            path = Path(f"status-{port}.log")
            if time.time() - path.stat().st_mtime > 10:
                raise ValueError()
            for line in path.read_text().splitlines()[3:]:
                if line == "ROUTING TABLE":
                    break
                name, addr, a, b, *_ = line.split(",")
                rows[name] = rows.get(name, 0) + int(a) + int(b)
            else:
                healthy = False
        except (OSError, ValueError):
            healthy = False
    return rows, healthy


def profile(port, vpn_domain, vpn_base):
    cfg = settings()
    check(port in cfg["inbounds"])
    return f"""client
dev tun
proto tcp-client
remote {vpn_domain} {listeners.public(cfg, vpn_base)[port]}
resolv-retry infinite
persist-key
persist-tun
auth-user-pass
remote-cert-tls server
tls-version-min 1.2
<ca>
{Path("pki/ca.crt").read_text().strip()}
</ca>
<cert>
{Path("pki/shared.crt").read_text().strip()}
</cert>
<key>
{Path("pki/shared.key").read_text().strip()}
</key>
"""
