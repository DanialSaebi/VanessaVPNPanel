from pathlib import Path
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent


class ReleaseTests(unittest.TestCase):
    def test_release_metadata(self):
        version = (ROOT / 'VERSION').read_text().strip()
        self.assertRegex(version, r'^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$')
        self.assertIn(f'v{version}', (ROOT / 'RELEASE_NOTES.md').read_text().splitlines()[0])
        compose = (ROOT / 'compose.yaml').read_text().splitlines()
        for image in ('panel', 'vpn'):
            self.assertIn(f'    image: vanessavpnpanel/{image}:{version}', compose)

    def test_standalone_scripts_use_same_release(self):
        def resolver(script):
            return (ROOT / script).read_text().split('latest_release() {')[1].split('\n}')[0]
        self.assertEqual(resolver('get.sh'), resolver('menu.sh'))
        self.assertEqual(resolver('up.sh'), resolver('menu.sh'))

    def test_version_display(self):
        menu = (ROOT / 'menu.sh').read_text()
        functions = menu[menu.index('latest_release() {'):menu.index('panel_url() {')]
        with tempfile.TemporaryDirectory() as directory:
            script = '''
            root=. tmp=. teal='' reset='' green='' amber=''
            curl() { printf '%s' "$result"; }
            result=$1
            ''' + functions + '\nversions'
            for current, remote, status in (
                ('1.9.9', 'v1.10.0', 'Update available'),
                ('2.0.0', 'v1.10.0', 'Installed version is newer'),
                ('1.7.0', 'v1.7.0', 'Up to date'),
                ('unknown', 'v1.7.0', 'Version unknown'),
                ('1.7.0', 'v1.8.0-beta', 'Update check unavailable'),
                ('1.7.0', '', 'Update check unavailable'),
            ):
                with self.subTest(current=current, remote=remote):
                    Path(directory, 'VERSION').write_text(current)
                    Path(directory, 'latest').unlink(missing_ok=True)
                    url = 'https://github.com/DanialSaebi/VanessaVPNPanel/releases/tag/' + remote
                    output = subprocess.check_output(['sh', '-ec', script, 'test', url],
                                                     cwd=directory, text=True)
                    self.assertIn(status, output)
