import unittest

from server.logs import display


def line(service, body):
    return f"{service} | 2026-12-18T09:50:37.478471268Z {body}\n"


class LogTest(unittest.TestCase):
    def test_summary(self):
        raw = [
            line("panel-1", "INFO | Panel ready"),
            line("VanessaVPNPanel-vpn", "Xray 26.10.31 started"),
            line("openvpn-1", "Initialization Sequence Completed"),
            line("edge-1", '{"level":"info","msg":"serving initial configuration"}'),
        ]
        self.assertEqual(
            list(display(raw)),
            [
                "2026-12-18 13:20:37 | Panel   | INFO  | Panel ready",
                "2026-12-18 13:20:37 | Xray    | INFO  | Proxy ready",
                "2026-12-18 13:20:37 | OpenVPN | INFO  | Listener ready",
                "2026-12-18 13:20:37 | Caddy   | INFO  | HTTPS gateway ready",
            ],
        )

    def test_sensitive_data_and_noise(self):
        raw = [
            line("edge", '{"level":"error","logger":"http.log.error","uri":"/sub/PRIVATE"}'),
            line("openvpn", "PRIVATE/192.0.2.1:123 MULTI: primary virtual IP"),
            line("openvpn", "[Warning] outbound failed vless://PRIVATE"),
            line("panel", "Traceback (most recent call last):"),
            "    password=PRIVATE\n",
            line("openvpn", "VERIFY OK: PRIVATE"),
        ]
        result = list(display(raw))
        self.assertEqual(len(result), 4)
        for text in result:
            self.assertNotRegex(text, r"PRIVATE|192\.0|\n|vless")

    def test_filter_and_bursts(self):
        info = line("panel", "INFO | User created")
        warning = line("panel", "WARN | Admin sign-in rejected")
        self.assertEqual(len(list(display([info] * 2))), 2)
        result = list(display([info] + [warning] * 10, errors=True))
        self.assertEqual(len(result), 2)
        self.assertIn("repeated 9 more", result[-1])

    def test_native_compose_output(self):
        raw = [
            line("panel-1", "2026-12-18 13:20:37 | INFO | Panel ready"),
            line("openvpn-1", "2026-12-18 13:20:37 | INFO | VPN TCP 8443 | Listener ready"),
            line("edge-1", "2026-12-18 13:20:37 | INFO | HTTPS | Gateway ready"),
        ]
        self.assertEqual(len(list(display(raw))), 3)
        self.assertEqual(list(display(raw, errors=True)), [])
