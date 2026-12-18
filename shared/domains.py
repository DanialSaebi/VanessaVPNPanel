"""Validate the two public hostnames and apply changes through the host worker."""

import ipaddress
import json
import os
import re
import socket
import ssl
import subprocess
import tempfile
import time
from pathlib import Path

NAME = re.compile(r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")


def vpn_host(value):
    if not isinstance(value, str) or "%" in value:
        return False
    try:
        ipaddress.ip_address(value)
        return True
    except ValueError:
        return bool(len(value) <= 253 and NAME.fullmatch(value.lower()))


def validate(panel, vpn):
    result = {}
    for key, value in (("DOMAIN", panel), ("VPN_DOMAIN", vpn)):
        if not isinstance(value, str) or not (
            vpn_host(value)
            if key == "VPN_DOMAIN"
            else len(value) <= 253 and NAME.fullmatch(value.lower())
        ):
            raise ValueError("Invalid domain")
        result[key] = value.lower()
    return result


def request(control, panel, vpn):
    values = validate(panel, vpn)
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(8)
        client.connect(str(control / "request.sock"))
        client.sendall(b"domains:" + json.dumps(values).encode("ascii"))
        client.shutdown(socket.SHUT_WR)
        if client.recv(16) != b"accepted":
            raise ValueError("Host unavailable")


def replace_domains(original, values):
    old = dict(line.split("=", 1) for line in original.splitlines() if "=" in line)
    aliases = set(old.get("SUB_DOMAINS", "").split(",")) | {old["DOMAIN"]}
    aliases.discard(values["DOMAIN"])
    values = {**values, "SUB_DOMAINS": ",".join(sorted(a for a in aliases if NAME.fullmatch(a)))}
    lines = [line for line in original.splitlines() if line.partition("=")[0] not in values]
    return "\n".join(lines + [f"{key}={value}" for key, value in values.items()]) + "\n"


def save(text):
    with tempfile.NamedTemporaryFile("w", dir=".", delete=False) as tmp:
        tmp.write(text)
    os.replace(tmp.name, ".env")


def check_certificate(host, port):
    context = ssl.create_default_context()
    for _ in range(24):
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=3) as sock:
                with context.wrap_socket(sock, server_hostname=host):
                    return
        except OSError:
            time.sleep(3)
    raise RuntimeError("New HTTPS certificate unavailable")


def apply(payload, client):
    values = validate(payload.get("DOMAIN"), payload.get("VPN_DOMAIN"))
    original = Path(".env").read_text()
    old = dict(line.split("=", 1) for line in original.splitlines() if "=" in line)
    command = [
        "docker",
        "compose",
        "up",
        "-d",
        "--wait",
        "--wait-timeout",
        "60",
        "--no-deps",
        "--no-build",
        "--pull",
        "never",
        "panel",
        "edge",
    ]
    client.sendall(b"accepted")
    client.close()
    time.sleep(2)
    save(replace_domains(original, values))
    try:
        subprocess.run(command, check=True, stdin=subprocess.DEVNULL, timeout=100)
        if values["DOMAIN"] != old["DOMAIN"]:
            check_certificate(values["DOMAIN"], int(old.get("PANEL_PORT", 9443)))
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
        save(original)
        subprocess.run(command, check=True, stdin=subprocess.DEVNULL, timeout=100)
        raise
