#!/bin/sh
set -eu

as_root() {
  if [ "$(id -u)" = 0 ]; then
    exec "$@"
  fi
  command -v sudo >/dev/null || {
    echo "Administrator access required. Log in as root or use an account with sudo." >&2
    exit 1
  }
  exec sudo -H -- "$@"
}

as_root python3 -I - <<'SCRIPT'
import fcntl
import os
from pathlib import Path
import re
import shutil
import subprocess
import zipfile


def find_backups():
    for path in sorted(Path.home().glob("vanessa*backup.*")):
        if (re.fullmatch(r"vanessa-(panel-)?backup\.[A-Za-z0-9]{8}", path.name)
                and not path.is_symlink() and (path / "users.db").is_file()
                and (path / "settings").is_file()):
            yield path
    for path in sorted(target.parent.glob("VanessaVPNPanel-*.zip")):
        if (re.fullmatch(r"VanessaVPNPanel-\d{8}-\d{6}\.zip", path.name)
                and not path.is_symlink() and path.is_file() and zipfile.is_zipfile(path)):
            with zipfile.ZipFile(path) as archive:
                if {"data/users.db", "images.tar"} <= set(archive.namelist()) and ({"docker-compose.yml","compose.yaml"} & set(archive.namelist())):
                    yield path


def confirm(prompt):
    print(prompt + " [y/N] ", end="", flush=True)
    answer = tty.readline()
    if not answer:
        raise SystemExit("Cancelled.")
    return answer.strip().lower() in ("y", "yes")


registry = Path("/etc/vanessa-panel.path")
target = Path(registry.read_text().strip()) if registry.exists() else Path("/opt/VanessaVPNPanel")
compose = target / "docker-compose.yml"
if not compose.is_file():
    compose = target / "compose.yaml"
if (target.resolve() != target or compose.is_symlink() or not compose.is_file()
        or "name: vanessavpnpanel" not in compose.read_text().splitlines()
        or not ((target / "app.py").is_file() or (target / "data/users.db").is_file() or (target / "data/postgres.ready").is_file())):
    raise SystemExit(f"No matching VanessaVPNPanel installation at {target}.")
lock = os.open(target, os.O_RDONLY | os.O_DIRECTORY)
try:
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    raise SystemExit("An update or removal is running.")

backups = list(find_backups())
try:
    tty = open("/dev/tty")
except OSError:
    raise SystemExit("Run in an interactive terminal.")
print(f"Removing {target} deletes the entire directory, all users, settings, certificates and VPN services.")
if backups:
    print("Found backups:", *backups, sep="\n  ")
delete_backups = confirm(f"Also delete the {len(backups)} listed backups?") if backups else False
if not backups:
    print("No panel backups found.")
paths = [target] + (backups if delete_backups else [])
for line in Path("/proc/self/mountinfo").read_text().splitlines():
    mount = Path(line.split()[4])
    if any(path == mount or path in mount.parents for path in paths):
        raise SystemExit(f"Unmount {mount} before removal.")
if not confirm("Permanently remove VanessaVPNPanel" + (" and the listed backups?" if delete_backups else "?")):
    raise SystemExit("Cancelled.")

os.chdir("/")
if shutil.which("docker"):
    down = ["docker", "compose", "-p", "vanessavpnpanel", "-f", str(compose),
            "down", "--volumes", "--remove-orphans"]
    if subprocess.call(down, env={**os.environ, "DOMAIN": "localhost"}):
        raise SystemExit("Docker Compose failed. Installation files and backups were kept.")
    images = subprocess.check_output(["docker", "image", "ls", "--format",
                                      "{{.Repository}}:{{.Tag}}"], text=True)
    for image in images.splitlines():
        if re.fullmatch(r"(?:ghcr.io/danialsaebi/)?vanessavpnpanel/(panel|vpn|edge):[\w.-]+", image):
            if subprocess.call(["docker", "image", "rm", image]):
                print(f"Could not remove image {image}.")
else:
    print("Docker CLI missing. Docker resources could not be checked.")
unit = Path("/etc/systemd/system/vanessa-update.socket")
if unit.is_file() and "VanessaVPNPanel release requests" in unit.read_text():
    subprocess.run(["systemctl", "disable", "--now", "vanessa-update.socket"], check=True)
    unit.unlink()
    unit.with_name("vanessa-update@.service").unlink(missing_ok=True)
    subprocess.run(["systemctl", "daemon-reload"], check=True)
    for directory, files in [("/usr/local/lib/vanessa", ("domains.py", "listeners.py", "up.sh", "menu.sh", "releases.py", "update-worker.py")),
                             ("/var/lib/vanessa-updates", ("lock", "status", "status.tmp", "custom-path"))]:
        for filename in files:
            (Path(directory) / filename).unlink(missing_ok=True)
        try:
            Path(directory).rmdir()
        except OSError:
            pass
shutil.rmtree(target)
registry.unlink(missing_ok=True)
command = Path("/usr/local/bin/vanessa")
if command.is_file() and not command.is_symlink():
    with command.open("rb") as stream:
        managed = stream.read(128).startswith(b"#!/bin/sh\n# VanessaVPNPanel managed command\n")
    if managed:
        command.unlink()
if delete_backups:
    for path in backups:
        if path.is_dir():
            shutil.rmtree(path)
        else:
            path.unlink()
print("VanessaVPNPanel removed.")
SCRIPT
