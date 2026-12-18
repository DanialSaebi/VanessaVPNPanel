"""Register an official Compose deployment in its dedicated host directory."""

import fcntl
import os
import re
import subprocess
from pathlib import Path

DEFAULT = Path("/opt/VanessaVPNPanel")
REGISTRY = Path("/etc/vanessa-panel.path")
BUNDLE = Path(__file__).resolve().parent
COMPOSE = "docker-compose.yml"


def validate(root, bundle, registered):
    if registered and root != registered:
        raise SystemExit(f"Another panel is registered at {registered}.")
    if len(root.parts) < 3 or not re.fullmatch(r"/[A-Za-z0-9_./-]+", str(root)):
        raise SystemExit("Use a dedicated directory such as /opt/VanessaVPNPanel.")
    # The update worker runs as root. Do not follow user-replaceable paths.
    for path in (root, *root.parents):
        st = path.stat()
        if st.st_uid or st.st_mode & 0o022:
            raise SystemExit(f"Use a root-owned directory with protected parents. Check {path}.")
    names = {p.name for p in bundle.iterdir()} - {"connect.py", "connect.sh"}
    for item in root.iterdir():
        if item.is_symlink() or item.name not in names | {".env", "data", "tls", "postgres"}:
            raise SystemExit(f"Use a dedicated Compose directory. Unexpected file: {item.name}")
        if item.name in ("data", "tls", "postgres"):
            if not item.is_dir():
                raise SystemExit("Invalid data or TLS directory.")
        elif not item.is_file() or item.stat().st_nlink != 1:
            raise SystemExit(f"Unexpected file type: {item.name}")
        elif item.name not in (COMPOSE, ".env") and not registered:
            raise SystemExit(f"Existing management file: {item.name}")
    if not (root / ".env").is_file():
        raise SystemExit("Save DOMAIN in .env before registration.")
    env = (root / ".env").read_text()
    if not re.search(r"^DOMAIN=[a-zA-Z0-9.-]+$", env, re.M):
        raise SystemExit("Set DOMAIN in .env.")
    for line in env.splitlines():
        if (
            line.strip()
            and not line.startswith("#")
            and not re.fullmatch(
                r"(DOMAIN=[a-zA-Z0-9.-]+|VPN_DOMAIN=[a-zA-Z0-9.:-]+|SUB_DOMAINS=[a-zA-Z0-9.,-]*|(?:PANEL_PORT|VPN_BASE)=[0-9]+|VPN_RANGE=[0-9]+-[0-9]+)",
                line,
            )
        ):
            raise SystemExit(
                "Use only DOMAIN, VPN_DOMAIN, PANEL_PORT, VPN_BASE and VPN_RANGE in .env."
            )

    def template(path):
        return "\n".join(
            re.sub(r"/(panel|vpn):[0-9]+\.[0-9]+\.[0-9]+$", r"/\1:VERSION", line)
            for line in path.read_text().splitlines()
            if not line.startswith("#")
        )

    import hashlib

    legacy = {
        "e396e4480277c74e813e4f8ebe66c05e8cdebc5906ea0ce34f7f86b9a69783d3",
        "548cf5eaa40cb162970be3b0fa608723b391fafa6d0ad0fc36d2378b4909b31a",
    }
    if (
        template(root / COMPOSE) != template(bundle / COMPOSE)
        and hashlib.sha256((root / COMPOSE).read_bytes()).hexdigest() not in legacy
    ):
        raise SystemExit("Expected the official docker-compose.yml. Keep custom ports in .env.")
    return names


def register():
    root = Path.cwd()
    lock = os.open(root, os.O_RDONLY | os.O_DIRECTORY)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    registered = Path(REGISTRY.read_text().strip()) if REGISTRY.exists() else None
    if not registered and (DEFAULT / ".env").exists() and (DEFAULT / "VERSION").exists():
        registered = DEFAULT
    files = validate(root, BUNDLE, registered)
    if root != DEFAULT and (DEFAULT / ".env").exists():
        raise SystemExit("Another installation exists at the default path.")
    command = Path("/usr/local/bin/vanessa")
    if command.is_symlink() or (
        command.exists()
        and not command.read_bytes().startswith(b"#!/bin/sh\n# VanessaVPNPanel managed command\n")
    ):
        raise SystemExit("An unrelated vanessa command already exists.")
    existing = (
        any((root / "data" / name).is_file() for name in ("users.db", "postgres.ready"))
        and (root / "data/settings").is_file()
    )
    if existing and (root / COMPOSE).read_bytes() != (BUNDLE / COMPOSE).read_bytes():
        # Use the same backup, recreation, health check and rollback as managed updates.
        REGISTRY.write_text(str(root) + "\n")
        try:
            subprocess.run(["sh", BUNDLE / "update.sh", root], check=True)
        except subprocess.CalledProcessError:
            if not registered and not (root / "VERSION").exists():
                REGISTRY.unlink(missing_ok=True)
            raise
        return
    subprocess.run(["sh", BUNDLE / "build.sh"], check=True)
    for name in sorted(files):
        target = root / name
        if name == COMPOSE and target.read_bytes() != (BUNDLE / name).read_bytes():
            backup = Path.home() / ("vanessa-compose-" + str(os.getpid()) + ".yml")
            with backup.open("xb") as f:
                f.write(target.read_bytes())
            print(f"Previous Compose file saved at {backup}", flush=True)
        tmp = root / (name + ".new")
        with tmp.open("xb") as f:
            f.write((BUNDLE / name).read_bytes())
        tmp.replace(target)
    REGISTRY.write_text(str(root) + "\n")
    subprocess.run(["sh", "menu.sh", "--install-command"], check=True)
    subprocess.run(["sh", "setup-updates.sh"], check=True)
    subprocess.run(["docker", "compose", "up", "-d", "--no-build", "--pull", "never"], check=True)


if __name__ == "__main__":
    os.umask(0o077)
    register()
