import os
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class IranUpdateTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.cwd = Path(tmp.name)
        self.panel = self.cwd / "panel with spaces"
        self.data = self.panel / "data"
        self.data.mkdir(parents=True)
        for file in ("panel/domain/routing.py", "build/update-iran.sh"):
            (self.panel / file).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / file, self.panel / file)
        curl = self.cwd / "curl"
        curl.write_text("""#!/bin/sh
for dest do :; done
case "$dest" in
  *iran-ip.txt) cp "$FIXTURES/ips" "$dest" ;;
  *iran-sites.txt) cp "$FIXTURES/sites" "$dest" ;;
  *) exit 1 ;;
esac
""")
        curl.chmod(0o755)
        (self.cwd / "ips").write_text("192.0.2.0/24\n" * 101)
        (self.cwd / "sites").write_text("example.org\n" * 101)

    def update(self):
        env = dict(os.environ, PATH=f"{self.cwd}:{os.environ['PATH']}", FIXTURES=str(self.cwd))
        return subprocess.run(
            ["sh", self.panel / "build/update-iran.sh"],
            cwd=self.cwd,
            env=env,
            capture_output=True,
            text=True,
        )

    def test_from_unrelated_directory(self):
        result = self.update()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.data / "iran-ip.txt").read_bytes(), (self.cwd / "ips").read_bytes())
        self.assertEqual(
            (self.data / "iran-sites.txt").read_bytes(), (self.cwd / "sites").read_bytes()
        )

    def test_invalid_download_keeps_both_lists(self):
        for name in ("iran-ip.txt", "iran-sites.txt"):
            (self.data / name).write_text("previous")
        (self.cwd / "sites").write_text("broken")
        result = self.update()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("Invalid iran-sites", result.stderr)
        self.assertEqual([p.read_text() for p in self.data.iterdir()], ["previous", "previous"])
