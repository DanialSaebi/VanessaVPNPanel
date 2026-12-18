#!/usr/bin/env python3
"""Read Docker Compose events without forwarding raw request or connection data."""

import argparse
import json
import re
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

TEHRAN = ZoneInfo("Asia/Tehran")
LINE = re.compile(r"^\s*([\w.-]+)\s*\|\s*(\d{4}-\d\d-\d\dT[0-9:.]+(?:Z|[+-]\d\d:\d\d))\s+(.*)$")
SERVICES = {"edge": "Caddy", "panel": "Panel", "openvpn": "OpenVPN", "vpn": "OpenVPN"}
# Match known events only. Even exception messages can contain a complete subscription URL.
VPN_EVENTS = [
    ("Initialization Sequence Completed", "INFO", "Listener ready"),
    ("MULTI: primary virtual IP", "INFO", "Client connected"),
    ("client-instance exiting", "INFO", "Client disconnected"),
    ("username/password verification failed", "WARN", "Sign-in rejected"),
    ("client-connect script failed", "WARN", "Client access denied"),
    ("TLS key negotiation failed", "WARN", "TLS negotiation timed out"),
    ("VERIFY ERROR", "WARN", "Certificate verification failed"),
    ("Inactivity timeout", "WARN", "Client timed out"),
    ("Options error", "ERROR", "Invalid OpenVPN configuration"),
    ("Cannot open TUN", "ERROR", "Cannot open tunnel device"),
    ("Address already in use", "ERROR", "Listener port already in use"),
    ("Exiting due to fatal error", "ERROR", "VPN process stopped unexpectedly"),
    ("SIGTERM[hard", "INFO", "Listener shutting down"),
    ("[init] users.db created", "INFO", "User database initialized"),
]


def classify(service, text):
    native = re.fullmatch(r"\d{4}-\d\d-\d\d [0-9:]{8} \| (INFO|WARN|ERROR) \| (.+)", text)
    if native:
        level, message = native.groups()
        if service != "Panel":
            label, _, message = message.partition(" | ")
            if not re.fullmatch(r"Gateway|Xray|VPN TCP [0-9]+|HTTPS", label):
                return
            service = label
        if re.fullmatch(r"[A-Za-z0-9 .,()_-]{1,120}", message):
            return service, level, message
        return
    if service == "Panel":
        event = re.fullmatch(r"(INFO|WARN|ERROR) \| ([A-Za-z0-9 .,()_-]{1,120})", text)
        if event:
            return service, *event.groups()
        if text.startswith("Traceback"):
            return service, "ERROR", "Unhandled application error"
        if text == "quota check failed":
            return service, "ERROR", "Quota check failed"
    elif service == "Caddy":
        try:
            obj = json.loads(text)
        except ValueError:
            obj = {}
        if isinstance(obj, dict):
            level = obj.get("level")
            if obj.get("msg") == "serving initial configuration":
                return service, "INFO", "HTTPS gateway ready"
            if level in ("warn", "error", "fatal", "panic"):
                logger = str(obj.get("logger", ""))
                message = (
                    "TLS certificate issue"
                    if logger.startswith("tls")
                    else "Upstream request failed"
                    if logger.startswith("http.log.error")
                    else "Gateway reported a problem"
                )
                return service, "WARN" if level == "warn" else "ERROR", message
    else:
        if re.search(r"Xray [\d.]+ started", text):
            return "Xray", "INFO", "Proxy ready"
        if re.search(r"\[(Error|Warning|Fatal)\]|^Failed to start:", text):
            level = "WARN" if "[Warning]" in text else "ERROR"
            message = (
                "Configuration rejected"
                if "config" in text.lower()
                else "Upstream timed out"
                if "timeout" in text.lower()
                else "Outbound connection failed"
                if "outbound" in text.lower()
                else "Proxy reported a problem"
            )
            return "Xray", level, message
        for marker, level, message in VPN_EVENTS:
            if marker in text:
                return service, level, message
    if re.search(r"\b(error|fatal|failed|panic)\b", text, re.I):
        return service, "ERROR", "Unclassified error (check raw logs)"
    if re.search(r"\bwarn(ing)?\b", text, re.I):
        return service, "WARN", "Unclassified warning (check raw logs)"


def events(lines):
    for line in lines:
        match = LINE.match(line)
        if not match:
            continue
        name, stamp, body = match.groups()
        # Compose may use a container name, service name or replica suffix.
        service = SERVICES.get(re.sub(r"[-_]\d+$", "", name).split("-")[-1])
        if not service:
            continue
        try:
            stamp = re.sub(r"\.\d+", "", stamp)  # Docker emits nanoseconds
            stamp = datetime.fromisoformat(stamp.replace("Z", "+00:00")).astimezone(TEHRAN)
        except ValueError:
            continue
        event = classify(service, body)
        if event:
            yield stamp, *event


def display(lines, errors=False):
    previous = None
    repeats = 0
    for stamp, service, level, message in events(lines):
        if errors and level == "INFO":
            continue
        line = f"{stamp:%Y-%m-%d %H:%M:%S} | {service:<7} | {level:<5} | {message}"
        # Keep distinct connections and admin actions, even in the same second.
        if level != "INFO" and line == previous:
            repeats += 1
            continue
        if repeats:
            yield f"{previous} (repeated {repeats} more)"
            repeats = 0
        previous = line
        yield line
    if repeats:
        yield f"{previous} (repeated {repeats} more)"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-f", "--follow", action="store_true")
    parser.add_argument("-n", "--tail", type=int, default=300, help="Raw lines per service")
    parser.add_argument("--errors", action="store_true", help="Only warnings and errors")
    parser.add_argument("service", nargs="?", choices=("panel", "openvpn", "edge"))
    args = parser.parse_args()
    if args.tail < 0:
        parser.error("tail must be non-negative")
    cmd = ["docker", "compose", "logs", "--no-color", "--timestamps", "--tail", str(args.tail)]
    if args.follow:
        cmd.append("--follow")
    if args.service:
        cmd.append(args.service)
    with subprocess.Popen(
        cmd,
        cwd=Path(__file__).resolve().parent,
        stdout=subprocess.PIPE,
        text=True,
        errors="replace",
    ) as proc:
        try:
            for line in display(proc.stdout, args.errors):
                print(line, flush=True)
            return proc.wait()
        except (KeyboardInterrupt, BrokenPipeError):
            proc.terminate()
            return 0


if __name__ == "__main__":
    sys.exit(main())
