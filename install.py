#!/usr/bin/env python3
import hashlib
import os
import platform
import re
import socket
import subprocess
import tempfile
import time
import zipfile
from pathlib import Path

XRAY = "https://github.com/XTLS/Xray-core/releases/download/v26.10.31/Xray-linux-64.zip"
SHA256 = "e4bd9119f50ae7c41658b1abd0679ae06f98bd864a2907ff33f2f2cf7081b214"


def ask(label, default, valid):
    while True:
        value = input(f"{label} [{default}]: ").strip() or default
        if valid(value):
            return value
        print("Invalid value. Try again.")


def port(label, default, maximum=65535):
    return int(ask(label, str(default), lambda v: v.isascii() and v.isdigit() and 1 <= int(v) <= maximum))


def get_xray():
    if Path("xray").is_file() and os.access("xray", os.X_OK):
        subprocess.run(["./xray", "version"], check=True, stdout=subprocess.DEVNULL)
        return
    with tempfile.TemporaryDirectory(dir=".") as tmp:
        archive = Path(tmp, "xray.zip")
        for prefix in ("", "https://ghfast.top/", "https://gh-proxy.com/"):
            result = subprocess.run(["curl","-fsSL","--proto","=https","--connect-timeout","12",
                                     "--max-time","120","--retry","2","-o",archive,prefix+XRAY])
            if not result.returncode and hashlib.sha256(archive.read_bytes()).hexdigest()==SHA256:
                break
        else:
            raise SystemExit("Unable to download verified Xray archive")
        with zipfile.ZipFile(archive) as z:
            binary = Path(z.extract("xray", tmp))
        binary.chmod(0o755)
        binary.replace("xray")


def install():
    os.chdir(Path(__file__).resolve().parent)
    os.umask(0o077)
    if Path(".env").exists() or any(Path("data", f).exists() for f in ("admin", "users.db", "settings")):
        raise SystemExit("Existing installation. Use sh build.sh && docker compose up -d --no-build")
    if platform.machine() != "x86_64" or not Path("/dev/net/tun").exists():
        raise SystemExit("Linux x86_64 and /dev/net/tun required")
    subprocess.run(["docker", "compose", "version"], check=True)
    subprocess.run(["docker", "info"], check=True, stdout=subprocess.DEVNULL)
    domain = ask("Public domain", "", lambda s: len(s) <= 253 and re.fullmatch(
        r"(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}", s)).lower()
    while True:
        panel = port("HTTPS panel port", 9443)
        base = port("First OpenVPN port (8 consecutive ports)", 8443, 65528)
        ports = [80, panel, *range(base, base+8)]
        if len(set(ports)) != len(ports):
            print("Ports overlap. TCP 80 is reserved for HTTPS validation.")
            continue
        try:
            for number in ports:
                with socket.socket() as sock:
                    sock.bind(("", number))
            break
        except OSError:
            if number==80:
                raise SystemExit("TCP 80 is required for certificate validation")
            print(f"TCP {number} unavailable")
    path = ask("Panel path", "/", lambda v: len(v) <= 128 and re.fullmatch(r"/|/?[a-zA-Z0-9_-]+(?:/[a-zA-Z0-9_-]+)*/?", v)).strip("/")
    iran = ask("Download Iran lists? y/n", "n", lambda v: v in ("y","n"))
    print(f"Open TCP 80, {panel}, {base}-{base+7}. Point {domain} to this server.")
    if input("Install? [y/N]: ").lower() != "y":
        return
    get_xray()
    for folder in ("tls","data"):
        Path(folder).mkdir(exist_ok=True)
        Path(folder).chmod(0o700)
    if iran == "y" and subprocess.call(["sh","update-iran.sh"]):
        print("Iran lists unavailable. Retry with sh /opt/VanessaVPNPanel/update-iran.sh")
    env = dict(os.environ, DOMAIN=domain, PANEL_PORT=str(panel), VPN_BASE=str(base), VPN_RANGE=f"{base}-{base+7}")
    subprocess.run(["sh","build.sh"], env=env, check=True)
    Path(".env").write_text(f"DOMAIN={domain}\nPANEL_PORT={panel}\nVPN_BASE={base}\nVPN_RANGE={base}-{base+7}\n")
    prefix = "/"+path if path else ""
    Path("data/panel_path").write_text(prefix)
    subprocess.run(["sh", "setup-updates.sh"], check=True)
    subprocess.run(["docker","compose","up","-d","--no-build","--pull","never"], env=env, check=True)
    for _ in range(60):
        if Path("data/initial").exists() and Path("data/current.json").exists():
            if subprocess.call(["sh", "menu.sh", "--install-command"]):
                print("Menu shortcut unavailable. Use the online menu.")
            print(f"https://{domain}:{panel}{prefix}/\nUsername: admin")
            print("Temporary password:", subprocess.check_output(
                ["docker","compose","exec","-T","panel","cat","/data/initial"],env=env,text=True))
            return
        time.sleep(1)
    raise SystemExit("Check docker compose logs --tail 30 and data/initial")


if __name__ == "__main__":
    install()
