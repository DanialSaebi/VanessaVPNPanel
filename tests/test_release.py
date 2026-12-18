import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ReleaseTests(unittest.TestCase):
    def test_release_metadata(self):
        version = (ROOT / "VERSION").read_text().strip()
        self.assertRegex(version, r"^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$")
        self.assertIn(f"v{version}", (ROOT / "RELEASE_NOTES.md").read_text().splitlines()[0])
        compose = (ROOT / "docker-compose.yml").read_text().splitlines()
        images = [line.strip() for line in compose if line.strip().startswith("image:")]
        self.assertIn("image: postgres:18-alpine", images)
        images.remove("image: postgres:18-alpine")
        self.assertEqual(
            images, [f"image: ghcr.io/danialsaebi/vanessavpnpanel/panel:{version}"] * 3
        )
        self.assertNotIn("VPN_RANGE", "\n".join(compose))

        self.assertFalse(any("build:" in line or "./xray" in line for line in compose))

    def test_image_only_install(self):
        for name in ("menu.sh", "get.sh", "up.sh", "install.py", "build.sh", "update.sh"):
            source = (ROOT / name if (ROOT / name).exists() else ROOT / "server" / name).read_text()
            for forbidden in ("git clone", "update-iran.sh", "get_xray", "docker build"):
                self.assertNotIn(forbidden, source)
        self.assertIn(":/bundle/.", (ROOT / "menu.sh").read_text())

    def test_version_display(self):
        menu = (ROOT / "menu.sh").read_text()
        functions = menu[menu.index("latest_release() {") : menu.index("panel_url() {")]
        with tempfile.TemporaryDirectory() as directory:
            script = (
                """
            root=. tmp=. teal='' reset='' green='' amber=''
            curl() { printf '%s' "$result"; }
            result=$1
            """
                + functions
                + "\nversions"
            )
            for current, remote, status in (
                ("1.9.9", "v1.10.0", "Update available"),
                ("2.0.0", "v1.10.0", "Installed version is newer"),
                ("1.7.0", "v1.7.0", "Up to date"),
                ("unknown", "v1.7.0", "Version unknown"),
                ("1.7.0", "v1.8.0-beta", "Update check unavailable"),
                ("1.7.0", "", "Update check unavailable"),
            ):
                with self.subTest(current=current, remote=remote):
                    Path(directory, "VERSION").write_text(current)
                    Path(directory, "latest").unlink(missing_ok=True)
                    url = "https://github.com/DanialSaebi/VanessaVPNPanel/releases/tag/" + remote
                    output = subprocess.check_output(
                        ["sh", "-ec", script, "test", url], cwd=directory, text=True
                    )
                    self.assertIn(status, output)
