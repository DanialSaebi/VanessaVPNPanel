"""Bounded, on-demand HTTPS measurements through a saved VLESS outbound."""

import http.client
import ipaddress
import json
import re
import socket
import statistics
import subprocess
import threading
import time
from contextlib import contextmanager

from panel.domain.routing import outbound

lock = threading.Lock()
last = {}
DESTINATION = "speed.cloudflare.com"


@contextmanager
def local_proxy(link):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    config = dict(
        log={"loglevel": "none"},
        inbounds=[dict(listen="127.0.0.1", port=port, protocol="http", settings={})],
        outbounds=[outbound(link)],
    )
    with subprocess.Popen(
        ["/xray", "run", "-c", "stdin:"],
        stdin=subprocess.PIPE,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    ) as proc:
        try:
            proc.stdin.write(json.dumps(config).encode())
            proc.stdin.close()
            for _ in range(50):
                if proc.poll() is not None:
                    raise OSError()
                try:
                    with socket.create_connection(("127.0.0.1", port), timeout=0.1):
                        break
                except OSError:
                    time.sleep(0.04)
            else:
                raise TimeoutError()
            yield port
        finally:
            proc.kill()


def measure(port, speed):
    conn = http.client.HTTPSConnection("127.0.0.1", port, timeout=7)
    conn.set_tunnel(DESTINATION, 443)
    deadline = time.monotonic() + 35

    def fetch(path, size, body=None):
        if time.monotonic() > deadline:
            raise TimeoutError()
        if conn.sock is None:
            conn.connect()
        started = time.monotonic()
        conn.request(
            "POST" if body else "GET",
            path,
            body=body,
            headers={
                "Cache-Control": "no-cache",
                "Accept-Encoding": "identity",
                "Content-Type": "application/octet-stream",
            },
        )
        response = conn.getresponse()
        data = response.read(size + 1)
        if response.status != 200 or len(data) > size:
            raise OSError()
        return data, max(0.000001, time.monotonic() - started)

    try:
        raw, _ = fetch("/cdn-cgi/trace", 4096)
        fields = dict(line.split("=", 1) for line in raw.decode().splitlines() if "=" in line)
        address = str(ipaddress.ip_address(fields["ip"]))
        country = fields.get("loc", "")
        if not re.fullmatch("[A-Z]{2}", country):
            country = ""
        samples = [fetch("/__down?bytes=0", 1024)[1] for _ in range(3)]
        result = dict(
            ip=address, country=country, latency=round(statistics.median(samples) * 1000, 1)
        )
        if speed:
            data, elapsed = fetch("/__down?bytes=5000000", 5000000)
            if len(data) != 5000000:
                raise OSError()
            result["download"] = round(40 / elapsed, 2)
            _, elapsed = fetch("/__up", 4096, bytes(1000000))
            result["upload"] = round(8 / elapsed, 2)
        return result
    finally:
        conn.close()


def test_link(link, speed):
    if not lock.acquire(False):
        return None
    try:
        now = time.monotonic()
        if now - last.get(speed, -100) < (30 if speed else 3):
            return None
        last[speed] = now
        with local_proxy(link) as port:
            return measure(port, speed)
    finally:
        lock.release()
