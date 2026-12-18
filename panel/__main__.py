"""Wire application services to PostgreSQL, Xray, OpenVPN and HTTP."""

import json
import logging
import os
import re
import secrets
import subprocess
import sys
import threading
from functools import partial
from pathlib import Path

from cryptography.fernet import Fernet

from panel.application.accounts import Accounts
from panel.domain.routing import check, compile_policy, settings
from panel.infrastructure.database import PostgresUsers, initialize, psycopg
from panel.infrastructure.openvpn import live, manage, profile
from panel.web.api import Handler, PanelServer, Services
from shared import admin_auth, domains, listeners, releases

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)


def fatal(kind, error, trace):
    log.error("Panel stopped (%s at line %d)", kind.__name__, trace.tb_lineno if trace else 0)


sys.excepthook = fatal
logging.addLevelName(logging.WARNING, "WARN")
log = logging.getLogger("panel")

os.umask(0o077)
os.chdir("/data")
domain = os.environ["DOMAIN"]
panel_port = int(os.environ.get("PANEL_PORT", "9443"))
origin = "https://" + domain + ("" if panel_port == 443 else f":{panel_port}")
vpn_base = int(os.environ.get("VPN_BASE", "8443"))
vpn_domain = os.environ.get("VPN_DOMAIN") or domain
check(domains.vpn_host(vpn_domain))


def write(name, value):
    p = Path(name + ".tmp")
    p.write_text(value)
    p.replace(name)


if not Path("admin").exists():
    write("salt", secrets.token_hex(24))
    pw = secrets.token_urlsafe(20)
    write("initial", pw)
    write("admin", admin_auth.record(pw, "admin"))

initialize()
keyfile = Path("subscription.key")
if not keyfile.exists():
    write(str(keyfile), Fernet.generate_key().decode())
vault = Fernet(keyfile.read_bytes())


def panel_path():
    file = Path("panel_path")
    return file.read_text().strip() if file.exists() else ""


def configure(cfg, mode, remap=False):
    config, options = compile_policy(cfg)
    write("test.json", json.dumps(config))
    subprocess.run(
        ["/xray", "run", "-test", "-c", "test.json"], capture_output=True, check=True, timeout=10
    )
    if remap:
        listeners.request(cfg["publicPorts"], releases.CONTROL)
    write("options.conf", options)
    write("ports", " ".join(cfg["inbounds"]))
    write(
        "public-ports",
        "".join(f"{key} {value}\n" for key, value in listeners.public(cfg, vpn_base).items()),
    )
    write("settings", json.dumps(cfg))
    Path("test.json").replace("current.json")
    if mode:
        try:
            if Path("reload").read_text() == "all":
                mode = "all"
        except FileNotFoundError:
            pass
        write("reload", mode)


if not Path("settings").exists() and not Path("original.json").exists():
    write("setup", "pending")
    configure(
        dict(
            outbounds=[dict(tag="default", link="")],
            dns="1.1.1.1,8.8.8.8",
            inbounds={"8443": "Main"},
            rules=[],
            dnsRoute="",
            filename="VanessaVPN",
        ),
        False,
    )
elif not Path("settings").exists():
    peer = json.loads(Path("original.json").read_text())["outbounds"][0]["settings"]["vnext"][0]
    link = "vless://{}@{}:{}?security=tls&type=tcp&fp=chrome&alpn=h2%2Chttp%2F1.1&encryption=none".format(
        peer["users"][0]["id"], peer["address"], peer["port"]
    )
    configure(
        dict(
            outbounds=[dict(tag="default", link=link)],
            dns="1.1.1.1,8.8.8.8",
            inbounds={"8443": "Main"},
            rules=[],
            dnsRoute="",
            filename="VanessaVPN",
        ),
        False,
    )
    Path("original.json").unlink()


def finish_setup(data):
    password = data["password"]
    new_hash = admin_auth.record(password, admin_auth.credentials()[0])
    cfg = settings()
    cfg["outbounds"] = [dict(tag="default", link=data["link"].strip())]
    cfg["dns"] = data["dns"].strip() or "1.1.1.1,8.8.8.8"
    cfg["filename"] = data["filename"].strip() or "VanessaVPN"
    configure(cfg, "all")
    write("admin", new_hash)
    Path("initial").unlink(missing_ok=True)
    Path("setup").unlink()
    sessions.clear()
    log.info("Setup complete")


sessions = {}
users = PostgresUsers(vault.encrypt)


def hash_password(password):
    return (
        subprocess.check_output(["openssl", "passwd", "-6", "-stdin"], input=password.encode())
        .decode()
        .strip()
    )


accounts = Accounts(users, vault.encrypt, hash_password, lambda name: manage("kill " + name), live)


def change(d):
    op = d["op"]
    if op == "path":
        path = d["path"].strip().strip("/")
        check(
            len(path) <= 128
            and (not path or re.fullmatch(r"[A-Za-z0-9_-]+(?:/[A-Za-z0-9_-]+)*", path))
        )
        write("panel_path", "/" + path if path else "")
        return
    if op == "admin":
        check(
            admin_auth.verify(d["old"], admin_auth.credentials()[0])
            and 14 <= len(d["password"]) <= 128
        )
        write("admin", admin_auth.record(d["password"], admin_auth.credentials()[0]))
        Path("initial").unlink(missing_ok=True)
        sessions.clear()
        return
    if op == "filename":
        cfg = settings()
        check(re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_. -]{0,62}", d["filename"]))
        cfg["filename"] = d["filename"]
        write("settings", json.dumps(cfg))
        return
    if op == "config":
        prev = settings()
        cfg = {
            key: d[key] for key in ("outbounds", "rules", "inbounds", "dns", "dnsRoute", "filename")
        }
        cfg["groups"] = d.get("groups", prev["groups"])
        previous = listeners.public(prev, vpn_base)
        ports = listeners.validate(d.get("publicPorts", previous), panel_port)
        check(ports.keys() == cfg["inbounds"].keys())
        cfg["publicPorts"] = ports
        mode = "all" if cfg["dns"] != prev["dns"] or previous != ports else "proxy"
        configure(cfg, mode, remap=previous != ports)
        for port in prev["inbounds"].keys() - cfg["inbounds"].keys():
            users.remove_port(port)
        return
    accounts.change(d, settings()["inbounds"])


threading.Thread(target=accounts.enforce, daemon=True).start()
server = PanelServer(("0.0.0.0", 8080), Handler)
server.services = Services(
    users,
    change,
    partial(profile, vpn_domain=vpn_domain, vpn_base=vpn_base),
    finish_setup,
    vault.decrypt,
    panel_path,
    sessions,
    vpn_base,
    vpn_domain,
    domain,
    origin,
    psycopg.IntegrityError,
)
log.info("Panel ready")
server.serve_forever()
