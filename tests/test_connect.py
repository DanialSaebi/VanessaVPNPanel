import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from server import connect
from shared import releases


class ComposeRegistrationTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.bundle = self.root / "bundle"
        self.bundle.mkdir()
        self.root = self.root / "project"
        self.root.mkdir()
        for name in ("VERSION", connect.COMPOSE, "menu.sh"):
            (self.bundle / name).write_bytes(Path(name).read_bytes())
        self.compose = self.root / connect.COMPOSE
        self.template = (self.bundle / connect.COMPOSE).read_text()
        self.compose.write_text(self.template)
        (self.root / ".env").write_text("DOMAIN=example.org\nPANEL_PORT=8440\n")
        (self.root / "data").mkdir()
        (self.root / "tls").mkdir()

    def validate(self, registered=None):
        # Emulate a root-owned /opt installation without requiring root in CI.
        original = Path.stat
        parents = {self.root, *self.root.parents}

        def stat(path, **kwargs):
            result = original(path, **kwargs)
            if path in parents:
                values = list(result)
                values[0] &= ~0o022
                values[4] = 0
                return os.stat_result(values)
            return result

        with patch.object(Path, "stat", stat):
            return connect.validate(self.root, self.bundle, registered)

    def test_existing_compose(self):
        self.compose.write_text(
            self.template.replace((self.bundle / "VERSION").read_text().strip(), "1.9.0")
        )
        self.validate()
        self.validate(self.root)

    def test_refuse_other_installation(self):
        with self.assertRaises(SystemExit):
            self.validate(Path("/opt/another"))

    def test_refuse_modified_stack(self):
        self.compose.write_text(self.template.replace("NET_ADMIN", "SYS_ADMIN"))
        with self.assertRaises(SystemExit):
            self.validate()

    def test_refuse_unrelated_files_and_symlinks(self):
        other = self.root / "unrelated"
        other.touch()
        with self.assertRaises(SystemExit):
            self.validate()
        other.unlink()
        (self.root / "menu.sh").symlink_to(self.compose)
        with self.assertRaises(SystemExit):
            self.validate(self.root)

    def test_filter_incompatible_downgrades(self):
        (self.root / "custom-path").touch()
        items = [{"tag_name": tag} for tag in ("v1.9.0", "v1.11.0")]
        with (
            patch.object(releases, "CONTROL", self.root),
            patch.object(releases, "github", side_effect=[items, items[1]]),
        ):
            self.assertEqual(releases.catalog(), ("1.11.0", ["1.11.0"]))
