"""Public TCP ports mapped to stable, internal OpenVPN listener IDs."""

import json
import os
import re
import socket
import subprocess
import tempfile
from pathlib import Path

SLOTS = {str(n) for n in range(8443, 8451)}
COMPOSE = Path("docker-compose.yml")
MARKER = " # managed-inbounds"


def validate(mapping, panel):
    if (
        not isinstance(mapping, dict)
        or not mapping
        or not mapping.keys() <= SLOTS
        or not all(
            type(v) is int and 1 <= v <= 65535 and v not in (80, panel) for v in mapping.values()
        )
        or len(set(mapping.values())) != len(mapping)
    ):
        raise ValueError("Invalid or conflicting inbound ports")
    return mapping


def public(cfg, base):
    return cfg.get("publicPorts", {k: base + int(k) - 8443 for k in cfg["inbounds"]})


def request(mapping, control):
    try:
        with socket.socket(socket.AF_UNIX) as client:
            client.settimeout(100)
            client.connect(str(control / "request.sock"))
            client.sendall(b"ports:" + json.dumps(mapping).encode("ascii"))
            client.shutdown(socket.SHUT_WR)
            if client.recv(16) == b"applied":
                return
    except OSError as error:
        raise ValueError("Port manager unavailable") from error
    raise ValueError("Port change failed")


def render(source, mapping, panel):
    validate(mapping, panel)
    entries = [f"{mapping[key]}:{key}/tcp" for key in sorted(mapping)]
    lines = source.splitlines(keepends=True)
    matches = [i for i, line in enumerate(lines) if line.rstrip().endswith(MARKER)]
    if len(matches) != 1:
        raise ValueError("Unexpected Compose file")
    lines[matches[0]] = "    ports: " + json.dumps(entries) + MARKER + "\n"
    return "".join(lines)


def save(text):
    with tempfile.NamedTemporaryFile("w", dir=".", delete=False) as tmp:
        tmp.write(text)
    os.replace(tmp.name, COMPOSE)


def apply(mapping=None):
    env = dict(line.split("=", 1) for line in Path(".env").read_text().splitlines() if "=" in line)
    panel = int(env.get("PANEL_PORT", 9443))
    original = COMPOSE.read_text()
    if mapping is None:
        cfg = json.loads(Path("data/settings").read_text())
        cfg.setdefault("inbounds", {"8443": "Main"})
        save(render(original, public(cfg, int(env.get("VPN_BASE", 8443))), panel))
        return
    updated = render(original, mapping, panel)
    if updated == original:
        return
    old = set(map(int, re.findall(r'"([0-9]+):[0-9]+/tcp"', original)))
    if not old:
        old.add(int(env.get("VPN_BASE", 8443)))
    for port in set(mapping.values()) - old:
        with socket.socket() as test:
            test.bind(("", port))
    command = [
        "docker",
        "compose",
        "up",
        "-d",
        "--no-deps",
        "--no-build",
        "--pull",
        "never",
        "openvpn",
    ]
    save(updated)
    try:
        subprocess.run(command, check=True, timeout=45, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        save(original)
        subprocess.run(command, check=True, timeout=45, stdin=subprocess.DEVNULL)
        raise


if __name__ == "__main__":
    apply()
