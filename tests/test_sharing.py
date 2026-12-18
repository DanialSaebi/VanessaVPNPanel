import base64
import hashlib
import unittest
from importlib.util import find_spec

from panel.application.subscriptions import issue, qr


class SharingTests(unittest.TestCase):
    def test_issue_creates_distinct_recoverable_tokens(self):
        digest, encrypted = issue(base64.b64encode)
        raw = base64.b64decode(encrypted)
        self.assertRegex(raw, rb"^[a-zA-Z0-9_-]{43}$")
        self.assertEqual(hashlib.sha256(raw).hexdigest(), digest)
        self.assertNotEqual(issue(base64.b64encode)[0], digest)

    @unittest.skipUnless(find_spec("segno"), "QR library installed in panel image")
    def test_standalone_qr(self):
        image = qr("https://example.org/sub/" + "a" * 43)
        self.assertIn('xmlns="http://www.w3.org/2000/svg"', image)
        self.assertIn("viewBox=", image)
        self.assertNotIn("example.org", image)

    @unittest.skipUnless(
        find_spec("psycopg") and find_spec("cryptography"), "Panel image dependencies"
    )
    def test_encrypted_snapshot(self):
        from panel.infrastructure.compact import pack, unpack

        data = {"users": [{"username": "sample"}], "config": {}}
        phrase = "test backup passphrase"
        encoded = pack(data, phrase)
        self.assertEqual(unpack(encoded, phrase), data)
        self.assertNotEqual(encoded, pack(data, phrase))
        with self.assertRaises(ValueError):
            unpack(encoded, phrase + "!")
        corrupted = bytearray(base64.b64decode(encoded))
        corrupted[-1] ^= 1
        with self.assertRaises(ValueError):
            unpack(base64.b64encode(corrupted), phrase)
