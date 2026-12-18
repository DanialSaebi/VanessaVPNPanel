import os
import secrets
import tempfile
import unittest
from pathlib import Path
from unittest.mock import call, patch

from shared import admin_auth


class AdminTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.addCleanup(os.chdir, Path.cwd())
        os.chdir(tmp.name)
        self.password = secrets.token_urlsafe(24)

    def test_existing_admin(self):
        Path("salt").write_bytes(b"test")
        Path("admin").write_text(admin_auth.digest(self.password, b"test"))
        self.assertTrue(admin_auth.verify(self.password, "admin"))
        self.assertFalse(admin_auth.verify(self.password, "someone"))

    def test_custom_admin(self):
        Path("admin").write_text(admin_auth.record(self.password, "owner"))
        self.assertTrue(admin_auth.verify(self.password, "owner"))
        self.assertFalse(admin_auth.verify(self.password, "admin"))
        self.assertNotIn(self.password, Path("admin").read_text())

    def test_menu_reset(self):
        Path("compose.yaml").touch()
        Path("data").mkdir()
        Path("data/admin").write_text("previous")
        Path("data/initial").touch()
        old_mask = os.umask(0o077)
        self.addCleanup(os.umask, old_mask)
        with (
            patch("os.geteuid", return_value=0),
            patch("sys.stdin.isatty", return_value=True),
            patch("builtins.input", side_effect=["RESET", "owner"]),
            patch("builtins.print"),
            patch("getpass.getpass", return_value=self.password),
            patch("subprocess.run") as run,
        ):
            admin_auth.reset()
        self.assertEqual(
            run.call_args_list,
            [
                call(["docker", "compose", "stop", "panel"], check=True),
                call(["docker", "compose", "start", "panel"], check=True),
            ],
        )
        os.chdir("data")
        self.assertFalse(Path("initial").exists())
        self.assertTrue(admin_auth.verify(self.password, "owner"))
