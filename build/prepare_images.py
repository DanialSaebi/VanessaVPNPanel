"""Build-time assets. Never run on a deployment host."""

import hashlib
import os
import subprocess
import tempfile
import zipfile
from pathlib import Path

XRAY = "https://github.com/XTLS/Xray-core/releases/download/v26.10.31/Xray-linux-64.zip"
SHA256 = "e4bd9119f50ae7c41658b1abd0679ae06f98bd864a2907ff33f2f2cf7081b214"


def get_xray():
    if Path("xray").is_file() and os.access("xray", os.X_OK):
        subprocess.run(["./xray", "version"], check=True, stdout=subprocess.DEVNULL)
        return
    with tempfile.TemporaryDirectory(dir=".") as tmp:
        archive = Path(tmp, "xray.zip")
        for prefix in ("", "https://ghfast.top/", "https://gh-proxy.com/"):
            result = subprocess.run(
                [
                    "curl",
                    "-fsSL",
                    "--proto",
                    "=https",
                    "--connect-timeout",
                    "12",
                    "--max-time",
                    "120",
                    "--retry",
                    "2",
                    "-o",
                    archive,
                    prefix + XRAY,
                ]
            )
            if not result.returncode and hashlib.sha256(archive.read_bytes()).hexdigest() == SHA256:
                break
        else:
            raise SystemExit("Unable to download verified Xray archive")
        with zipfile.ZipFile(archive) as z:
            binary = Path(z.extract("xray", tmp))
        binary.chmod(0o755)
        binary.replace("xray")


if __name__ == "__main__":
    get_xray()
    subprocess.run(["sh", "build/update-iran.sh"], check=True)
