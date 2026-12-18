import json
import subprocess

from panel.domain.routing import dns_servers, outbound, validate_filename


def setup_error(data, link_only=False):
    link = data.get("link")
    if not isinstance(link, str):
        return "link"
    if link.strip():
        try:
            parsed = outbound(link.strip())
            if link_only:
                subprocess.run(
                    ["/xray", "run", "-test", "-c", "stdin:"],
                    input=json.dumps({"outbounds": [parsed]}).encode(),
                    capture_output=True,
                    check=True,
                    timeout=10,
                )
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            return "xray"
        except (ValueError, TypeError, AttributeError):
            return "link"
    if link_only:
        return
    password = data.get("password")
    if not isinstance(password, str) or not 14 <= len(password) <= 128:
        return "password"
    try:
        dns_servers(data["dns"].strip() or "1.1.1.1,8.8.8.8")
    except (ValueError, KeyError, AttributeError):
        return "dns"
    try:
        validate_filename(data["filename"].strip() or "VanessaVPN")
    except (ValueError, KeyError, AttributeError):
        return "filename"
