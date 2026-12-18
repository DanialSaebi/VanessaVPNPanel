import subprocess
from pathlib import Path
import unittest
from unittest.mock import patch
import releases


class UpdateTests(unittest.TestCase):
    def test_only_stable_versions(self):
        for tag in ('v1.8.0-beta', '1.8.0', 'v1.8', 'v01.8.0', 'v1.8.0\n', 'v1.8.0;id', 'v1/2/3'):
            self.assertIsNone(releases.stable({'tag_name': tag}))
        for key in ('draft', 'prerelease'):
            self.assertIsNone(releases.stable({'tag_name': 'v1.8.0', key: True}))

    def test_catalog(self):
        items = [{'tag_name': tag} for tag in ['v1.9.0', 'v1.10.0', 'v1.11.0-alpha']]
        with patch.object(releases, 'github', side_effect=[items, items[1]]):
            self.assertEqual(releases.catalog(), ('1.10.0', ['1.10.0', '1.9.0']))

    def test_invalid_or_unlisted_version_never_contacts_socket(self):
        with patch.dict(releases._cache, versions=['1.8.0']), patch('socket.socket') as sock:
            for version in ('1.7.0', '../../', '1.8.0;id', {}, None):
                with self.assertRaises(ValueError):
                    releases.submit(version)
            sock.assert_not_called()

    def test_pinned_release(self):
        script = Path('menu.sh').read_text()
        select = script[script.index('select_version() {'):script.index('bundle() {')]
        for value in ['v1.9.0', '1.8.2', '1.9.0;echo', '1.9.0\n1.9.0', '1.9.0-rc', '1.10.0']:
            result = subprocess.run(['sh', '-ec', select + 'select_version "$1"',
                                     'test', value], capture_output=True)
            self.assertEqual(result.returncode == 0, value in ('v1.9.0', '1.10.0'))
