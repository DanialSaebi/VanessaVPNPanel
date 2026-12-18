"""Panel credentials shared by the web app and the local administrator menu."""

import getpass
import hashlib
import hmac
import os
import re
import secrets
import subprocess
import sys
import warnings
from pathlib import Path


def digest(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=67108864).hex()


def credentials():
    value = Path("admin").read_text()
    if ":" not in value:
        # Legacy installations kept only the password hash in this file.
        return "admin", Path("salt").read_bytes(), value
    name, salt, hashed = value.split(":")
    return name, salt.encode(), hashed


def verify(password, username):
    name, salt, hashed = credentials()
    return hmac.compare_digest(digest(password, salt), hashed) and name == username


def record(password, username):
    salt = secrets.token_hex(24)
    return f"{username}:{salt}:{digest(password, salt.encode())}"


def reset():
    import fcntl

    if os.geteuid() or not sys.stdin.isatty():
        raise SystemExit("Run vanessa in an interactive administrator terminal.")
    os.umask(0o077)
    lock = os.open(".", os.O_DIRECTORY | os.O_RDONLY)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        prompt_reset()
    finally:
        os.close(lock)


def prompt_reset():
    if not Path("data/admin").is_file() or not any(
        Path(f).is_file() for f in ("docker-compose.yml", "compose.yaml")
    ):
        raise SystemExit("Panel is not initialized.")
    print("This signs out all administrators and restarts only the panel.")
    if input("Type RESET to continue: ").strip() != "RESET":
        print("Cancelled.")
        return
    name = input("New admin username [admin]: ").strip() or "admin"
    if not re.fullmatch(r"[a-zA-Z0-9_.-]{1,32}", name):
        raise SystemExit("Use 1–32 letters, digits, dots, underscores or hyphens.")
    warnings.simplefilter("error", getpass.GetPassWarning)
    password = getpass.getpass("New password (14–128 characters): ")
    if not 14 <= len(password) <= 128 or not password.strip():
        raise SystemExit("Invalid password length or blank password.")
    if password != getpass.getpass("Repeat password: "):
        raise SystemExit("Passwords do not match.")
    value = record(password, name)
    pending = Path("data/.admin-" + secrets.token_hex(16) + ".tmp")
    try:
        with pending.open("x") as stream:
            stream.write(value)
        subprocess.run(["docker", "compose", "stop", "panel"], check=True)
        try:
            pending.replace("data/admin")
            Path("data/initial").unlink(missing_ok=True)
            print("Admin credentials saved.")
        finally:
            subprocess.run(["docker", "compose", "start", "panel"], check=True)
    finally:
        pending.unlink(missing_ok=True)


if __name__ == "__main__":
    try:
        reset()
    except BlockingIOError:
        sys.exit("Another management operation is running.")
    except (EOFError, KeyboardInterrupt, getpass.GetPassWarning):
        sys.exit("Interrupted.")
    except (OSError, subprocess.CalledProcessError) as error:
        sys.exit(f"Admin reset error: {error}")
