import os
import tempfile
import unittest
from pathlib import Path
from subprocess import CalledProcessError
from unittest.mock import Mock, patch

from panel.application.accounts import Accounts, blocked
from panel.domain.routing import outbound, share_link
from panel.infrastructure import diagnostics
from shared import listeners


class ListenerTests(unittest.TestCase):
    def test_external_ports_keep_slot_identity(self):
        template = Path("docker-compose.yml").read_text()
        ports = {"8443": 1194, "8446": 32001}
        updated = listeners.render(template, ports, 9443)
        self.assertIn('["1194:8443/tcp", "32001:8446/tcp"]', updated)
        edited = listeners.render(updated, {"8446": 443}, 9443)
        self.assertIn('["443:8446/tcp"]', edited)
        self.assertNotIn("1194:8443", edited)
        self.assertEqual(listeners.public({"inbounds": ports}, 5000), {"8443": 5000, "8446": 5003})

    def test_bad_ports(self):
        for mapping in (
            {},
            {"8443": 80},
            {"8443": 9443},
            {"8443": True},
            {"8443": 0},
            {"8443": 65536},
            {"8443": 1234, "8444": 1234},
            {"8451": 1234},
        ):
            with self.assertRaises(ValueError):
                listeners.validate(mapping, 9443)

    def test_rollback(self):
        template = Path("docker-compose.yml").read_text()
        with tempfile.TemporaryDirectory() as root:
            cwd = os.getcwd()
            try:
                os.chdir(root)
                Path(".env").write_text("DOMAIN=example.org")
                listeners.COMPOSE.write_text(template)
                with patch(
                    "shared.listeners.subprocess.run",
                    side_effect=[CalledProcessError(1, "docker"), None],
                ) as run:
                    with self.assertRaises(CalledProcessError):
                        listeners.apply({"8443": 8443})
                    self.assertEqual(run.call_count, 2)
                    self.assertEqual(listeners.COMPOSE.read_text(), template)
            finally:
                os.chdir(cwd)


class ServiceTests(unittest.TestCase):
    def test_accounts_injected_store(self):
        users = Mock()
        svc = Accounts(users, lambda _: b"cipher", lambda _: "hash", Mock(), Mock())
        cmd = dict(
            op="add",
            name="example",
            mode="days",
            days="2",
            ports=["8445"],
            limit="12",
            password="example-000",
        )
        svc.change(cmd, {"8445": "One"})
        args = users.add.call_args.args
        self.assertEqual(args[:4], ("example", "hash", 12 * 2**30, 0))
        self.assertEqual(args[-3:], (2, "8445", b"cipher"))
        self.assertTrue(blocked(dict(ports="8445", expire_ts=0, vol_limit=100, vol_used=90), 10))

    def test_json_reject_lossy_change(self):
        config = outbound(
            "vless://00000000-0000-4000-8000-000000000001@example.org:443?security=tls"
        )
        config["streamSettings"]["unknown"] = True
        with self.assertRaises(ValueError):
            share_link(config)

    def test_probe_goes_through_proxy(self):
        with patch.object(diagnostics.http.client, "HTTPSConnection") as conn:
            response = conn.return_value.getresponse.return_value
            response.status = 200
            response.read.side_effect = [b"ip=192.0.2.1\nloc=DE\n", b"", b"", b""]
            result = diagnostics.measure(34567, False)
            conn.assert_called_once_with("127.0.0.1", 34567, timeout=7)
            conn.return_value.set_tunnel.assert_called_once_with("speed.cloudflare.com", 443)
            self.assertEqual((result["ip"], result["country"]), ("192.0.2.1", "DE"))
            self.assertNotIn("download", result)


class DomainTests(unittest.TestCase):
    def test_old_subscriptions_and_ip_override(self):
        from shared.domains import replace_domains, validate

        old = "DOMAIN=a.example.org\nSUB_DOMAINS=b.example.org\nVPN_BASE=5010\n"
        new = replace_domains(old, validate("c.example.org", "192.0.2.5"))
        self.assertIn("SUB_DOMAINS=a.example.org,b.example.org", new)
        self.assertIn("VPN_DOMAIN=192.0.2.5", new)
        self.assertIn("VPN_BASE=5010", new)
        back = replace_domains(new, validate("a.example.org", "2001:db8::1"))
        self.assertIn("SUB_DOMAINS=b.example.org,c.example.org", back)
        for host in ["a.example.org\nPORT=8", "vpn.example.org:1234", "https://vpn.example.org"]:
            with self.assertRaises(ValueError):
                validate("a.example.org", host)
