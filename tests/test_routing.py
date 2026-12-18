import json
import os
import tempfile
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

from panel.domain.routing import compile_policy, outbound, settings, share_link


class PolicyTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.addCleanup(os.chdir, os.getcwd())
        os.chdir(directory.name)
        Path("inbounds.json").write_text('[{"sniffing":{"enabled":true}}]')
        link = f"vless://{uuid.uuid4()}@example.org:443?security=tls"
        Path("settings").write_text(json.dumps(dict(link=link, dns="1.1.1.1")))
        self.cfg = settings()
        self.cfg["outbounds"].append(dict(tag="second", link=link))

    def test_migration(self):
        config, options = compile_policy(self.cfg)
        self.assertEqual(config["outbounds"][0]["tag"], "default")
        self.assertEqual(config["routing"]["rules"], [])
        self.assertEqual(options, 'push "dhcp-option DNS 1.1.1.1"\n')

    @patch("panel.domain.routing.iran", side_effect=[["domain:ir"], ["192.0.2.0/24"]])
    def test_order_and_scope(self, _):
        self.cfg["inbounds"]["8444"] = "Secondary"
        self.cfg["dnsRoute"] = "second"
        self.cfg["rules"] = [
            dict(kind=k, port="8444", tag="second", value="example.org")
            for k in ("sites", "iran-sites", "iran-ip", "all")
        ]
        config, _ = compile_policy(self.cfg)
        dns, sites, domains, ips, catchall = config["routing"]["rules"]
        self.assertEqual(dns["port"], "53")
        self.assertEqual(sites["domain"], ["domain:example.org"])
        self.assertEqual(domains["domain"], ["domain:ir"])
        self.assertEqual(ips["ip"], ["192.0.2.0/24"])
        self.assertEqual(catchall["source"], ["10.15.0.0/24"])
        self.assertTrue(config["inbounds"][0]["sniffing"]["routeOnly"])

    def test_invalid_references(self):
        for field, value in [
            ("filename", "bad\r\nheader"),
            ("dnsRoute", "missing"),
            ("inbounds", {"80": "Bad"}),
            ("dns", "localhost"),
            ("rules", [dict(kind="all", port="8445", tag="second")]),
        ]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                compile_policy({**self.cfg, field: value})

    def test_setup_tcp_header_none(self):
        link = (
            f"vless://{uuid.uuid4()}@vpn.example.org:443?encryption=none&security=tls"
            "&type=tcp&sni=vpn.example.org&fp=chrome#%F0%9F%87%A9%F0%9F%87%AA%20Demo"
        )
        explicit = link.replace("&sni=", "&headerType=none&sni=")
        self.assertEqual(outbound(explicit), outbound(link))
        with self.assertRaises(ValueError):
            outbound(explicit.replace("headerType=none", "headerType=invalid"))

    def test_skip_outbound(self):
        self.cfg["outbounds"] = [dict(tag="default", link="")]
        config, _ = compile_policy(self.cfg)
        self.assertEqual(
            config["outbounds"], [dict(tag="default", protocol="blackhole", settings={})]
        )
        self.assertEqual(self.cfg["target"], "No outbound configured")

    def test_domain_group(self):
        self.assertEqual(len(self.cfg["groups"]), 4)
        self.cfg["rules"] = [dict(kind="group:Music", port="", tag="second")]
        config, _ = compile_policy(self.cfg)
        rule = config["routing"]["rules"][0]
        self.assertIn("domain:spotify.com", rule["domain"])
        self.assertEqual(rule["outboundTag"], "second")
        self.cfg["groups"] = [dict(name="Music", domains="Example.org, example.org\nexample.net")]
        config, _ = compile_policy(self.cfg)
        self.assertEqual(
            config["routing"]["rules"][0]["domain"], ["domain:example.org", "domain:example.net"]
        )

    def test_invalid_group(self):
        self.cfg["rules"] = [dict(kind="group:Music", port="", tag="default")]
        for groups in (
            [],
            [dict(name="Music", domains="https://example.com")],
            [dict(name="Music", domains="example.com")] * 2,
        ):
            with self.assertRaises(ValueError):
                compile_policy({**self.cfg, "groups": groups})


class TransportTests(unittest.TestCase):
    def test_transports(self):
        import base64
        import subprocess

        binary = Path(__file__).resolve().parents[1] / "xray"
        key = base64.urlsafe_b64encode(os.urandom(32)).decode().rstrip("=")
        for query in (
            "tcp&headerType=none",
            "raw&headerType=http&host=example.org",
            "ws&path=%2Fws&ed=256",
            "grpc&serviceName=test&mode=multi",
            "xhttp&mode=auto",
            "httpupgrade",
            "kcp&seed=test&headerType=srtp",
            "hysteria&auth=test",
            "tcp&security=reality&flow=xtls-rprx-vision&pbk=" + key,
        ):
            with self.subTest(query=query):
                if "security=" not in query:
                    query += "&security=tls"
                config = outbound(f"vless://{uuid.uuid4()}@[2001:db8::1]:443?type=" + query)
                self.assertEqual(config["settings"]["vnext"][0]["address"], "2001:db8::1")
                self.assertEqual(outbound(share_link(config)), config)
                if binary.is_file():
                    subprocess.run(
                        [binary, "run", "-test", "-c", "stdin:"],
                        check=True,
                        input=json.dumps(dict(outbounds=[config])),
                        text=True,
                        capture_output=True,
                        timeout=10,
                    )

    def test_reject_unsafe_and_invalid_options(self):
        for query in (
            "type=unknown",
            "security=reality",
            "type=ws&allowInsecure=true",
            "type=xhttp&extra=%7B%22downloadSettings%22%3A%7B%7D%7D",
            "type=ws&type=tcp",
        ):
            with self.subTest(query=query), self.assertRaises(ValueError):
                outbound(f"vless://{uuid.uuid4()}@vpn.example.org:443?" + query)
