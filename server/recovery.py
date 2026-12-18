"""Manage full VanessaVPNPanel ZIP exports from the terminal menu."""

import fcntl
import json
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import zipfile
from contextlib import closing
from pathlib import Path

REGISTRY = Path("/etc/vanessa-panel.path")
TARGET = Path(REGISTRY.read_text().strip()) if REGISTRY.exists() else Path("/opt/VanessaVPNPanel")
REQUIRED = {
    ".env",
    "images.tar",
    "start.sh",
    "export.sh",
    "archive.py",
    "data/admin",
    "data/salt",
    "data/settings",
    "data/current.json",
    "data/users.db",
    "data/subscription.key",
    "data/pki/ca.crt",
    "data/pki/ca.key",
    "data/pki/server.key",
    "data/pki/server.crt",
    "data/pki/shared.key",
    "data/pki/shared.crt",
}


def complete(names):
    names = set(names)
    return REQUIRED <= names and (
        {"docker-compose.yml", "VERSION", "menu.sh", "setup-updates.sh"} <= names
        or {"compose.yaml", "app.py", "xray"} <= names
    )


def check_panel(directory):
    compose = directory / "docker-compose.yml"
    if not compose.is_file():
        compose = directory / "compose.yaml"
    if (
        not compose.is_file()
        or "name: vanessavpnpanel" not in compose.read_text().splitlines()
        or not any((directory / "data" / f).is_file() for f in ("users.db", "postgres.ready"))
    ):
        raise SystemExit(f"No initialized VanessaVPNPanel installation at {directory}.")


def backup():
    check_panel(TARGET)
    print("Creating a private ZIP with accounts, certificates and Docker images...", flush=True)
    result = subprocess.check_output(["sh", "export.sh"], cwd=TARGET, text=True)
    path = Path(result.strip().splitlines()[-1]).resolve()
    with zipfile.ZipFile(path) as source:
        if not complete(source.namelist()):
            raise ValueError("Incomplete backup. Check panel initialization and certificates.")
    print(path, flush=True)
    return path


def choose_archive():
    archives = sorted(TARGET.parent.glob("VanessaVPNPanel-*.zip"), reverse=True)
    for index, archive in enumerate(archives, 1):
        print(f"  {index}) {archive}")
    value = input("Backup number or absolute ZIP path (Enter to cancel): ").strip()
    if not value:
        raise SystemExit("Cancelled.")
    if value.isdecimal() and 1 <= int(value) <= len(archives):
        return archives[int(value) - 1]
    path = Path(value)
    if not path.is_absolute() or not path.is_file():
        raise SystemExit("Unknown backup.")
    return path


def unpack(archive, stage):
    with zipfile.ZipFile(archive) as source:
        names = source.namelist()
        if len(set(names)) != len(names) or not complete(names):
            raise ValueError("Incomplete or duplicate ZIP entries.")
        for item in source.infolist():
            path = Path(item.filename)
            if (
                path.is_absolute()
                or ".." in path.parts
                or path.as_posix() != item.filename.rstrip("/")
            ):
                raise ValueError("Invalid archive path.")
            if item.filename in REQUIRED and not item.file_size:
                raise ValueError(f"Empty file: {item.filename}")
        source.extractall(stage)
    check_panel(stage)
    for name in ("settings", "current.json"):
        json.loads((stage / "data" / name).read_bytes())
    with closing(sqlite3.connect((stage / "data/users.db").as_uri() + "?mode=ro", uri=True)) as db:
        if db.execute("pragma integrity_check").fetchall() != [("ok",)]:
            raise ValueError("Database integrity check failed.")
        db.execute("select username from users limit 1")
    (stage / "tls").mkdir(exist_ok=True)
    if (stage / "xray").is_file():
        (stage / "xray").chmod(0o755)
    subprocess.run(["docker", "compose", "config", "-q"], cwd=stage, check=True)


def restore():
    archive = choose_archive()
    print(f"Restore {archive}? Only use your own trusted exports. This runs archived code as root.")
    installed = TARGET.exists()
    if installed:
        print("The current panel will be backed up and replaced. VPN sessions will disconnect.")
    if input("Type RESTORE to continue: ").strip() != "RESTORE":
        raise SystemExit("Cancelled.")
    with tempfile.TemporaryDirectory(dir=TARGET.parent) as temp:
        stage = Path(temp) / "panel"
        unpack(archive, stage)
        # Keep the original outside the temporary directory until startup succeeds.
        if installed:
            for line in Path("/proc/self/mountinfo").read_text().splitlines():
                mount = Path(line.split()[4])
                if TARGET == mount or TARGET in mount.parents:
                    raise SystemExit(f"Unmount {mount} before replacing the panel.")
            previous = backup()
            saved = Path(temp + ".previous")
            subprocess.run(["docker", "compose", "down"], cwd=TARGET, check=True)
            TARGET.rename(saved)
        try:
            stage.rename(TARGET)
            subprocess.run(["sh", "start.sh"], cwd=TARGET, check=True)
        except (Exception, KeyboardInterrupt):
            if TARGET.exists():
                subprocess.run(["docker", "compose", "down"], cwd=TARGET)
                TARGET.rename(stage)
            if installed:
                saved.rename(TARGET)
                print("Restoring previous installation...", flush=True)
                with zipfile.ZipFile(previous) as source:
                    images = source.extract("images.tar", temp)
                subprocess.run(["docker", "load", "-i", images], check=True)
                subprocess.run(
                    ["docker", "compose", "up", "-d", "--no-build", "--pull", "never"],
                    cwd=TARGET,
                    check=True,
                )
            raise
        if installed:
            shutil.rmtree(saved)
        (TARGET / "images.tar").unlink()
    print("Restore complete.")


def main(action):
    os.umask(0o077)
    if TARGET.resolve() != TARGET or TARGET.is_symlink():
        raise SystemExit("Unexpected installation path.")
    lock = os.open(TARGET.parent, os.O_RDONLY | os.O_DIRECTORY)
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if TARGET.exists():
        check_panel(TARGET)
        panel_lock = os.open(TARGET, os.O_RDONLY | os.O_DIRECTORY)
        fcntl.flock(panel_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    if action == "4":
        backup()
    elif action == "5":
        restore()


if __name__ == "__main__":
    try:
        main(sys.argv[1])
    except BlockingIOError:
        sys.exit("Another management operation is running.")
    except (
        OSError,
        sqlite3.Error,
        zipfile.BadZipFile,
        ValueError,
        subprocess.CalledProcessError,
    ) as error:
        sys.exit(f"Operation failed: {error}")
