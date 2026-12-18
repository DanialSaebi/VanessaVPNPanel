import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from zipfile import ZipFile

from server import recovery


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.archive = self.root / "backup.zip"
        self.stage = self.root / "staging"
        db = self.root / "users.db"
        with closing(sqlite3.connect(db)) as connection, connection:
            connection.execute("CREATE TABLE users(username TEXT, vol_used INTEGER)")
            connection.execute("INSERT INTO users VALUES ('example', 42)")
        with ZipFile(self.archive, "w") as archive:
            for name in recovery.REQUIRED - {"compose.yaml", "data/users.db"}:
                archive.writestr(name, "{}")
            archive.write(db, "data/users.db")
            archive.writestr("app.py", "legacy")
            archive.writestr("xray", "legacy")
            archive.writestr("compose.yaml", "name: vanessavpnpanel\n")

    @patch("server.recovery.subprocess.run")
    def test_valid_export(self, run):
        recovery.unpack(self.archive, self.stage)
        with closing(sqlite3.connect(self.stage / "data/users.db")) as db:
            self.assertEqual(db.execute("SELECT * FROM users").fetchall(), [("example", 42)])
        run.assert_called_once_with(
            ["docker", "compose", "config", "-q"], cwd=self.stage, check=True
        )

    def test_reject_unsafe_paths(self):
        with ZipFile(self.archive, "a") as archive:
            archive.writestr("../outside", "invalid")
        with self.assertRaises(ValueError):
            recovery.unpack(self.archive, self.stage)
        self.assertFalse((self.root / "outside").exists())

    def test_reject_incomplete_archive(self):
        with ZipFile(self.archive, "w") as archive:
            archive.writestr("app.py", "legacy")
            archive.writestr("xray", "legacy")
            archive.writestr("compose.yaml", "name: vanessavpnpanel")
        with self.assertRaises(ValueError):
            recovery.unpack(self.archive, self.stage)
        self.assertFalse(self.stage.exists())
