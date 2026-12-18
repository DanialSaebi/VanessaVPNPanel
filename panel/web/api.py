"""HTTP endpoints for administrators and subscribers."""

import hashlib
import json
import logging
import re
import secrets
import subprocess
import threading
import time
from dataclasses import dataclass
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Callable

from cryptography.fernet import InvalidToken

from panel.application.accounts import blocked
from panel.application.setup import setup_error
from panel.application.subscriptions import qr
from panel.domain.routing import check, outbound, settings, share_link
from panel.infrastructure import compact, diagnostics
from panel.infrastructure.openvpn import live
from shared import admin_auth, domains, listeners, releases

log = logging.getLogger("panel")


@dataclass
class Services:
    users: object
    change: Callable
    profile: Callable
    finish_setup: Callable
    decrypt: Callable
    panel_path: Callable
    sessions: dict
    vpn_base: int
    vpn_domain: str
    domain: str
    origin: str
    conflict: type


# Never include request fields, paths, exception text or credentials in logs.
CHANGES = {
    "add": "User created",
    "edit": "User updated",
    "delete": "User removed",
    "kick": "Disconnect requested",
    "reset": "Usage reset",
    "admin": "Admin password updated",
    "path": "Panel address updated",
    "config": "Network configuration saved",
    "filename": "Profile filename updated",
}

attempts = {}
lock = threading.Lock()
PAGES = {
    "overview",
    "users",
    "backups",
    "domain-groups",
    "inbounds",
    "outbounds",
    "routing",
    "dns",
    "settings",
    "panel-path",
    "security",
    "updates",
}


class PanelServer(ThreadingHTTPServer):
    def handle_error(self, request, client_address):
        import sys

        error = sys.exc_info()[0]
        if not issubclass(error, (ConnectionError, TimeoutError)):
            log.error("Request failed (%s)", error.__name__)


class Handler(BaseHTTPRequestHandler):
    timeout = 8

    def log_message(self, *a):
        pass

    def send(self, data={}, code=200, cookie=None, mime="application/json"):
        self.send_response(code)
        self.send_header("Content-Type", mime)
        if mime == "application/x-openvpn-profile":
            self.send_header(
                "Content-Disposition", f'attachment; filename="{settings()["filename"]}.ovpn"'
            )
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header(
            "Content-Security-Policy",
            "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
        )
        if cookie is not None:
            self.send_header(
                "Set-Cookie",
                f"__Host-session={cookie}; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age={28800 if cookie else 0}",
            )
        self.end_headers()
        self.wfile.write((data if isinstance(data, str) else json.dumps(data)).encode())

    def token(self):
        return dict(
            x.strip().partition("=")[::2] for x in self.headers.get("Cookie", "").split(";")
        ).get("__Host-session", "")

    def route(self):
        prefix = self.server.services.panel_path()
        path = self.path.partition("?")[0]
        if prefix and path == prefix and self.command == "GET":
            self.send_response(302)
            self.send_header("Location", prefix + "/")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            return False
        if not path.startswith(prefix + "/"):
            self.send({}, 404)
            return False
        self.path = path[len(prefix) :]
        return True

    def do_GET(self):
        path = self.path.partition("?")[0]
        if path in {
            "/assets/index.css",
            "/assets/account.css",
            "/assets/index.js",
            "/assets/management.js",
            "/assets/account.js",
            "/assets/network.js",
            "/assets/updates.js",
            "/assets/outbounds.js",
        }:
            asset = Path(__file__).with_name(path.rsplit("/", 1)[1])
            mime = "text/css" if asset.suffix == ".css" else "application/javascript"
            return self.send(asset.read_text(), mime=mime + "; charset=utf-8")
        if path in ("/favicon.svg", "/favicon.ico"):
            return self.send(
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" rx="9" fill="#090d12"/><path fill="#66f3ca" d="M2 5h10l10 18-5 11Z"/><path fill="#2fc69f" d="M18 37 29 5h9L23 37Z"/><path fill="#abffe7" d="M16 5h9l-4 10Z"/></svg>',
                mime="image/svg+xml",
            )
        match = re.fullmatch(
            r"/sub/([A-Za-z0-9_-]{43})(?:/(status|password|qr|profile/([0-9]{4})))?", path
        )
        if match:
            token, action, port = match.groups()
            rows = self.server.services.users.subscription(
                hashlib.sha256(token.encode()).hexdigest()
            )
            if not rows:
                return self.send({}, 404)
            if not action:
                return self.send(
                    Path("/panel/web/account.html").read_text(), mime="text/html; charset=utf-8"
                )
            if action == "qr":
                return self.send(
                    qr(f"{self.server.services.origin}/sub/{token}"), mime="image/svg+xml"
                )
            r = rows[0]
            online, healthy = live()
            n = online.get(r["username"], 0)
            cfg = settings()
            allowed = {k: v for k, v in cfg["inbounds"].items() if k in r["ports"].split(",")}
            enabled = bool(r["share_access"] and allowed and not blocked(r, n))
            if action == "password":
                if not enabled or not r["vpn_secret"]:
                    return self.send({}, 403)
                try:
                    return self.send(
                        dict(password=self.server.services.decrypt(r["vpn_secret"]).decode())
                    )
                except InvalidToken:
                    return self.send({}, 403)
            if port:
                if not enabled or port not in allowed:
                    return self.send({}, 403)
                return self.send(
                    self.server.services.profile(port), mime="application/x-openvpn-profile"
                )
            status = (
                "Suspended"
                if not allowed
                else "Expired"
                if r["expire_ts"] and r["expire_ts"] <= time.time()
                else "Quota reached"
                if blocked(r, n)
                else (
                    "Online"
                    if r["username"] in online
                    else "Available"
                    if healthy
                    else "Status unavailable"
                )
            )
            return self.send(
                dict(
                    username=r["username"],
                    status=status,
                    used=r["vol_used"] + n,
                    limit=r["vol_limit"],
                    expiry=r["expire_ts"],
                    days=r["duration_days"],
                    now=int(time.time()),
                    started=r["activated_ts"] or r["created_ts"],
                    last=r["last_connect"],
                    filename=cfg["filename"],
                    publicPorts={
                        k: listeners.public(cfg, self.server.services.vpn_base)[k] for k in allowed
                    }
                    if enabled
                    else {},
                    ports=allowed if enabled else {},
                )
            )
        if not self.route():
            return
        if self.path == "/" or self.path[1:] in PAGES:
            return self.send(
                Path("/panel/web/index.html").read_text(), mime="text/html; charset=utf-8"
            )
        if self.server.services.sessions.get(self.token(), 0) < time.time():
            return self.send({}, 401)
        if self.path == "/connection":
            return self.send(settings())
        if self.path != "/state":
            return self.send({}, 404)
        online, healthy = live()
        users = self.server.services.users.list_users()
        for r in users:
            n = (online or {}).get(r["username"])
            r["active"] = n is not None
            r["blocked"] = bool(blocked(r, n or 0))
            r["vol_used"] += n or 0
        cfg = settings()
        cfg["publicPorts"] = listeners.public(cfg, self.server.services.vpn_base)
        cfg["revision"] = str(Path("settings").stat().st_mtime_ns)
        del cfg["outbounds"], cfg["rules"], cfg["groups"]
        self.send(
            dict(
                **cfg,
                release=releases.info(),
                adminName=admin_auth.credentials()[0],
                setup=Path("setup").exists(),
                vpnDomain=self.server.services.vpn_domain,
                path=self.server.services.panel_path() + "/",
                now=int(time.time()),
                domain=self.server.services.domain,
                users=users,
                up=healthy,
                initial=Path("initial").exists(),
            )
        )

    def do_POST(self):
        if not self.route():
            return
        if (
            self.headers.get("Origin") != self.server.services.origin
            or self.headers.get("Content-Type") != "application/json"
        ):
            return self.send({}, 403)
        try:
            size = int(self.headers["Content-Length"])
            if self.path == "/restore":
                if self.server.services.sessions.get(self.token(), 0) < time.time():
                    return self.send({}, 401)
                check(0 < size <= 12 * 1024 * 1024)
            else:
                check(0 < size <= 131072)
            d = json.loads(self.rfile.read(size))
            if self.path in ("/convert", "/diagnose"):
                if self.server.services.sessions.get(self.token(), 0) < time.time():
                    return self.send({}, 401)
                check(isinstance(d, dict) and not Path("setup").exists())
                if self.path == "/convert":
                    try:
                        if "link" in d:
                            return self.send(dict(config=outbound(d["link"])))
                        return self.send(dict(link=share_link(d["config"])))
                    except (AttributeError, RecursionError):
                        return self.send({}, 400)
                item = next((x for x in settings()["outbounds"] if x["tag"] == d["tag"]), None)
                check(item and item["link"])
                try:
                    result = diagnostics.test_link(item["link"], d.get("speed") is True)
                    return self.send(result or {}, 200 if result else 429)
                except (OSError, ValueError, KeyError, diagnostics.http.client.HTTPException):
                    return self.send({}, 502)
            with lock:
                now = time.time()
                if self.path == "/login":
                    ip = self.headers.get("X-Forwarded-For")
                    for key in list(attempts):
                        if attempts[key][-1] < now - 300:
                            del attempts[key]
                    tries = attempts[ip] = [t for t in attempts.get(ip, []) if t > now - 300]
                    if len(tries) >= 6:
                        return self.send({}, 429)
                    if not admin_auth.verify(d["password"], d["name"]):
                        tries.append(now)
                        log.warning(
                            "Admin sign-in rejected"
                            if len(tries) < 6
                            else "Admin sign-in rate limit reached"
                        )
                        return self.send({}, 401)
                    attempts.pop(ip, None)
                    for key in list(self.server.services.sessions):
                        if self.server.services.sessions[key] < now:
                            del self.server.services.sessions[key]
                    token = secrets.token_urlsafe(32)
                    self.server.services.sessions[token] = now + 28800
                    log.info("Admin signed in")
                    return self.send(cookie=token)
                if self.server.services.sessions.get(self.token(), 0) < now:
                    return self.send({}, 401)
                if self.path in ("/setup-link", "/setup"):
                    check(Path("setup").exists() and isinstance(d, dict))
                    link_only = self.path == "/setup-link"
                    field = setup_error(d, link_only)
                    if field:
                        return self.send(dict(field=field), 400)
                    if link_only:
                        return self.send()
                    try:
                        self.server.services.finish_setup(d)
                    except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                        log.warning("Setup configuration failed Xray validation")
                        return self.send(dict(field="xray"), 422)
                    return self.send(cookie="")
                if Path("setup").exists() and self.path != "/logout":
                    return self.send({}, 409)
                if self.path == "/backup":
                    return self.send(
                        dict(archive=compact.export(d["phrase"], self.server.services.decrypt))
                    )
                if self.path == "/restore":
                    data = compact.unpack(d["archive"], d["phrase"])
                    if live()[0]:
                        return self.send({}, 409)
                    count = compact.restore(data, self.server.services)
                    log.info("Compact backup restored")
                    return self.send(dict(count=count))
                if self.path == "/domains":
                    try:
                        domains.request(releases.CONTROL, d["panel"], d["vpn"])
                    except OSError:
                        return self.send({}, 503)
                    return self.send({}, 202)
                if self.path == "/check-releases":
                    return self.send(releases.info(force=True))
                if self.path == "/install-release":
                    try:
                        accepted = releases.submit(d["version"])
                    except OSError:
                        return self.send({}, 503)
                    if not accepted:
                        return self.send({}, 409)
                    log.info("Administrator requested release %s", d["version"])
                    return self.send({}, 202)
                if self.path == "/profile":
                    return self.send(
                        self.server.services.profile(
                            d.get("port", next(iter(settings()["inbounds"])))
                        ),
                        mime="application/x-openvpn-profile",
                    )
                if self.path == "/subscription":
                    users = self.server.services.users
                    name = d["name"]
                    # Existing tabs send a revoke boolean instead of an action.
                    action = d.get("action", "read")
                    if "revoke" in d:
                        action = "revoke" if d["revoke"] else "replace"
                    check(action in ("read", "replace", "revoke"))
                    if action != "read":
                        revoke = action == "revoke"
                        check(
                            users.set_subscription(
                                name, revoke, not revoke and d.get("access") is True
                            )
                        )
                        log.info("Subscription revoked" if revoke else "Subscription issued")
                    row = users.get(name)[0]
                    url = ""
                    if row["link_secret"]:
                        token = self.server.services.decrypt(row["link_secret"]).decode()
                        check(hashlib.sha256(token.encode()).hexdigest() == row["subscription"])
                        url = f"{self.server.services.origin}/sub/{token}"
                    return self.send(
                        dict(
                            url=url,
                            active=bool(row["subscription"]),
                            access=bool(row["share_access"]),
                            qr=qr(url) if url and d.get("qr") else "",
                        )
                    )
                if self.path == "/logout":
                    log.info("Admin signed out")
                    self.server.services.sessions.pop(self.token(), None)
                    return self.send(cookie="")
                check(self.path == "/change")
                self.server.services.change(d)
                log.info(CHANGES[d["op"]])
                self.send()
        except (ConnectionError, TimeoutError):
            return
        except (ValueError, TypeError, KeyError, IndexError, self.server.services.conflict):
            log.warning("Request rejected (invalid input or conflicting record)")
            self.send({}, 400)
        except subprocess.CalledProcessError:
            log.error("Configuration or password command failed")
            self.send({}, 400)
        except Exception as error:
            log.error("Operation failed (%s)", type(error).__name__)
            self.send({}, 500)
