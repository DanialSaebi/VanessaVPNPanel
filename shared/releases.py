"""Public GitHub releases and the panel's local update client."""

import json
import re
import socket
import threading
import time
from pathlib import Path
from urllib.request import Request, urlopen

API = "https://api.github.com/repos/DanialSaebi/VanessaVPNPanel/releases"
CONTROL = Path("/var/lib/vanessa-updates")
VERSION = re.compile(r"(?:0|[1-9][0-9]{0,5})(?:\.(?:0|[1-9][0-9]{0,5})){2}")


def number(version):
    return tuple(map(int, version.split(".")))


def stable(item):
    tag = item.get("tag_name", "")
    if (
        not item.get("draft")
        and not item.get("prerelease")
        and tag.startswith("v")
        and VERSION.fullmatch(tag[1:])
    ):
        return tag[1:]


def github(path):
    request = Request(API + path, headers={"User-Agent": "VanessaVPNPanel"})
    with urlopen(request, timeout=6) as response:
        return json.load(response)


def catalog():
    versions = {stable(item) for item in github("?per_page=100")}
    minimum = (1, 11, 0)
    versions = {v for v in versions if v and number(v) >= minimum}
    latest = stable(github("/latest"))
    if not latest:
        raise ValueError("Invalid stable version")
    if number(latest) >= minimum:
        versions.add(latest)
    return latest, sorted(versions, key=number, reverse=True)


_cache = {}
_lock = threading.Lock()


def refresh():
    try:
        latest, versions = catalog()
        _cache.update(latest=latest, versions=versions, offline=False)
    except (OSError, ValueError, TypeError, AttributeError):
        _cache.update(offline=True)
    finally:
        _cache.update(checking=False, checked=time.monotonic())


def info(force=False):
    with _lock:
        age = time.monotonic() - _cache.get("checked", -10000)
        if not _cache.get("checking") and age > (60 if force or _cache.get("offline") else 600):
            _cache["checking"] = True
            threading.Thread(target=refresh, daemon=True).start()
    current = Path("/VERSION").read_text().strip()
    latest = _cache.get("latest")
    try:
        job = json.loads((CONTROL / "status").read_text())
    except (OSError, ValueError):
        job = {}
    if job.get("state") == "running" and time.time() - job.get("time", 0) > 3600:
        job["state"] = "failed"
    return dict(
        _cache,
        current=current,
        available=bool(latest and number(latest) > number(current)),
        enabled=(CONTROL / "request.sock").is_socket(),
        job=job,
    )


def submit(version):
    if (
        not isinstance(version, str)
        or version not in _cache.get("versions", [])
        or not VERSION.fullmatch(version)
    ):
        raise ValueError("Unknown version")
    if version == Path("/VERSION").read_text().strip():
        raise ValueError("Already installed")
    with socket.socket(socket.AF_UNIX) as client:
        client.settimeout(4)
        client.connect(str(CONTROL / "request.sock"))
        client.sendall(version.encode("ascii"))
        client.shutdown(socket.SHUT_WR)
        return client.recv(16) == b"accepted"
