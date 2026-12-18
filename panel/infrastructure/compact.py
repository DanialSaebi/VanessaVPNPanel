"""Portable, encrypted account and routing snapshots, independent of host files."""

import base64
import gzip
import hashlib
import io
import json
import re
import secrets
import zlib

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

from panel.domain.routing import check, settings
from panel.infrastructure.database import connect

MAX_SIZE = 8 * 1024 * 1024
MAGIC = b"VANESSA01"
FIELDS = "username pass vol_limit vol_used expire_ts created_ts last_connect last_disconnect last_ip duration_days activated_ts ports subscription vpn_secret share_access link_secret".split()


def cipher(password, salt):
    check(isinstance(password, str) and 14 <= len(password) <= 256)
    return AESGCM(
        hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=67108864, dklen=32)
    )


def pack(data, password):
    raw = json.dumps(data, separators=(",", ":")).encode()
    check(len(raw) <= 4 * MAX_SIZE)
    salt, nonce = secrets.token_bytes(16), secrets.token_bytes(12)
    blob = (
        MAGIC
        + salt
        + nonce
        + cipher(password, salt).encrypt(nonce, gzip.compress(raw, compresslevel=5), MAGIC)
    )
    check(len(blob) <= MAX_SIZE)
    return base64.b64encode(blob).decode()


def unpack(text, password):
    try:
        blob = base64.b64decode(text, validate=True)
        check(blob.startswith(MAGIC) and 53 <= len(blob) <= MAX_SIZE)
        compressed = cipher(password, blob[9:25]).decrypt(blob[25:37], blob[37:], MAGIC)
        with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
            raw = stream.read(4 * MAX_SIZE + 1)
        check(len(raw) <= 4 * MAX_SIZE)
        return json.loads(raw)
    except (InvalidTag, EOFError, OSError, zlib.error) as error:
        raise ValueError("Invalid archive") from error


def export(password, decrypt):
    with connect() as db:
        rows = db.execute("select * from users order by username").fetchall()
    for row in rows:
        for field in ("vpn_secret", "link_secret"):
            if row[field] is not None:
                row[field] = decrypt(row[field]).decode()
    return pack(dict(users=rows, config=settings()), password)


def restore(data, services):
    cfg = data["config"]
    previous = settings()
    check(cfg["inbounds"].keys() == previous["inbounds"].keys())
    cfg.pop("publicPorts", None)
    check(isinstance(data["users"], list))
    for row in data["users"]:
        check(set(row) == set(FIELDS) and re.fullmatch(r"[a-zA-Z0-9_-]{1,32}", row["username"]))
        check(not row["ports"] or set(row["ports"].split(",")) <= cfg["inbounds"].keys())
        check(row["share_access"] in (0, 1))
        if row["link_secret"] is not None:
            check(
                re.fullmatch(r"[A-Za-z0-9_-]{43}", row["link_secret"])
                and hashlib.sha256(row["link_secret"].encode()).hexdigest() == row["subscription"]
            )
        for field in ("vpn_secret", "link_secret"):
            if row[field] is not None:
                row[field] = services.users.encrypt(row[field].encode())
    changed = False
    try:
        with connect() as db:
            db.execute("lock table users in access exclusive mode")
            db.execute("delete from users")
            with db.cursor() as cur:
                cur.executemany(
                    f"insert into users ({','.join(FIELDS)}) values ({','.join(['%s'] * len(FIELDS))})",
                    ([r[k] for k in FIELDS] for r in data["users"]),
                )
            services.change({**cfg, "op": "config"})
            changed = True
    except Exception:
        if changed:
            services.change({**previous, "op": "config"})
        raise
    return len(data["users"])
