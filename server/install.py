#!/usr/bin/env python3
import os
import platform
import re
import shutil
import socket
import subprocess
import sys
import time
from pathlib import Path

from domains import vpn_host


def ask(label, default, valid):
    while True:
        value = input(f"{label} [{default}]: ").strip() or default
        if valid(value):
            return value
        print("Invalid value. Try again.")


def port(label, default, maximum=65535):
    return int(
        ask(label, str(default), lambda v: v.isascii() and v.isdigit() and 1 <= int(v) <= maximum)
    )


def install():
    os.chdir(Path(__file__).resolve().parent)
    os.umask(0o077)
    if Path(".env").exists() or any(
        Path("data", f).exists() for f in ("admin", "users.db", "settings")
    ):
        raise SystemExit("Existing installation. Use vanessa option 2.")
    if platform.machine() != "x86_64" or not Path("/dev/net/tun").exists():
        raise SystemExit("Linux x86_64 and /dev/net/tun required")
    subprocess.run(["docker", "compose", "version"], check=True)
    subprocess.run(["docker", "info"], check=True, stdout=subprocess.DEVNULL)

    def valid_domain(s):
        return len(s) <= 253 and re.fullmatch(
            r"(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}", s
        )

    domain = ask("Panel domain", "", valid_domain).lower()
    vpn_domain = ask(
        "OpenVPN host or IP (separate DNS-only hostname recommended)", domain, vpn_host
    ).lower()
    while True:
        panel = port("HTTPS panel port", 9443)
        base = port("OpenVPN TCP port", 8443)
        ports = [80, panel, base]
        if len(set(ports)) != len(ports):
            print("Ports overlap. TCP 80 is reserved for HTTPS validation.")
            continue
        try:
            for number in ports:
                with socket.socket() as sock:
                    sock.bind(("", number))
            break
        except OSError:
            if number == 80:
                raise SystemExit("TCP 80 is required for certificate validation")
            print(f"TCP {number} unavailable")
    path = ask(
        "Panel path",
        "/",
        lambda v: len(v) <= 128 and re.fullmatch(r"/|/?[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*/?", v),
    ).strip("/")
    print(f"Open TCP 80, {panel}, {base}. Point {domain} and {vpn_domain} to this server.")
    if input("Install? [y/N]: ").lower() != "y":
        return
    if len(sys.argv) > 1:
        target = Path(sys.argv[1])
        shutil.copytree(Path.cwd(), target)
        os.chdir(target)
    for folder in ("tls", "data"):
        Path(folder).mkdir(exist_ok=True)
        Path(folder).chmod(0o700)
    env = dict(
        os.environ, DOMAIN=domain, PANEL_PORT=str(panel), VPN_BASE=str(base), VPN_DOMAIN=vpn_domain
    )
    subprocess.run(["sh", "build.sh"], env=env, check=True)
    Path(".env").write_text(
        f"DOMAIN={domain}\nPANEL_PORT={panel}\nVPN_BASE={base}\nVPN_DOMAIN={vpn_domain}\n"
    )
    prefix = "/" + path if path else ""
    Path("data/panel_path").write_text(prefix)
    subprocess.run(["sh", "setup-updates.sh"], check=True)
    subprocess.run(["sh", "menu.sh", "--install-command"], check=True)
    subprocess.run(["docker", "compose", "up", "-d"], env=env, check=True)
    for _ in range(60):
        if Path("data/initial").exists() and Path("data/current.json").exists():
            print(f"https://{domain}:{panel}{prefix}/\nUsername: admin")
            print(
                "Temporary password:",
                subprocess.check_output(
                    ["docker", "compose", "exec", "-T", "panel", "cat", "/data/initial"],
                    env=env,
                    text=True,
                ),
            )
            return
        time.sleep(1)
    raise SystemExit("Check docker compose logs --tail 30 and data/initial")


if __name__ == "__main__":
    install()
