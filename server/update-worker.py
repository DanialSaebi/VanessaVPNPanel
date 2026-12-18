"""One systemd socket connection can request one published version."""

import fcntl
import json
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, "/usr/local/lib/vanessa")
import domains
import listeners
from releases import CONTROL, VERSION, github, stable


def report(version, state):
    tmp = CONTROL / "status.tmp"
    tmp.write_text(json.dumps(dict(version=version, state=state, time=int(time.time()))))
    tmp.replace(CONTROL / "status")


def run():
    path = Path("/etc/vanessa-panel.path")
    os.chdir(path.read_text().strip() if path.exists() else "/opt/VanessaVPNPanel")
    with socket.socket(fileno=0) as client, (CONTROL / "lock").open("a") as lock:
        client.settimeout(3)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        raw = client.recv(1024)
        if raw.startswith((b"ports:", b"domains:")):
            while len(raw) < 1024:
                part = client.recv(1024 - len(raw))
                if not part:
                    break
                raw += part
            if len(raw) >= 1024:
                return
            directory = os.open(".", os.O_RDONLY | os.O_DIRECTORY)
            try:
                fcntl.flock(directory, fcntl.LOCK_EX | fcntl.LOCK_NB)
                if raw.startswith(b"domains:"):
                    domains.apply(json.loads(raw[8:]), client)
                    return
                listeners.apply(json.loads(raw[6:]))
                client.sendall(b"applied")
            except (OSError, ValueError, subprocess.SubprocessError):
                print("Network change rejected or Docker unavailable", file=sys.stderr)
            finally:
                os.close(directory)
            return
        version = raw.decode("ascii")
        if not VERSION.fullmatch(version) or version == Path("VERSION").read_text().strip():
            return
        report(version, "running")
        success = False
        try:
            client.sendall(b"accepted")
            client.close()
            if stable(github("/tags/v" + version)) != version:
                return
            result = subprocess.run(
                ["/bin/sh", "/usr/local/lib/vanessa/menu.sh", "--update", "--version", version],
                stdin=subprocess.DEVNULL,
                env={**os.environ, "HOME": "/root"},
            )
            success = result.returncode == 0
        finally:
            report(version, "success" if success else "failed")


if __name__ == "__main__":
    run()
