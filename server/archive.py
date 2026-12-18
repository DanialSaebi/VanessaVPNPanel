import os
import sqlite3
import zipfile
from pathlib import Path

os.chdir("/src")
with sqlite3.connect("file:/out/users.db?mode=ro", uri=True) as copy:
    assert copy.execute("pragma integrity_check").fetchone()[0] == "ok"
    copy.execute("select username from users limit 1")
with zipfile.ZipFile("/out/transfer.zip", "w", zipfile.ZIP_DEFLATED, compresslevel=2) as z:
    for f in Path(".").glob("*"):
        if f.name in ("postgres", ".git", ".idea") or f.is_symlink():
            continue
        for f in [f] if f.is_file() else f.rglob("*"):
            if (
                ".git" not in f.parts
                and ".idea" not in f.parts
                and not f.name.startswith("status-")
                and not f.is_symlink()
                and f.is_file()
                and f.name != "images.tar"
                and str(f)
                not in (
                    "data/postgres.ready",
                    "data/status.log",
                    "data/reload",
                    "data/users.db",
                    "data/test.json",
                )
                and not f.name.endswith((".tmp", "-wal", "-shm", "-journal", ".lock"))
            ):
                z.write(f)
    z.write("/out/users.db", "data/users.db")
    z.write("/out/images.tar", "images.tar")
with zipfile.ZipFile("/out/transfer.zip") as z:
    assert z.testzip() is None
