"""Compile the panel's ordered routing policy into Xray and OpenVPN settings."""

import ipaddress
import json
import re
import uuid
from pathlib import Path
from urllib.parse import parse_qsl, urlsplit


def check(ok):
    if not ok:
        raise ValueError("Invalid gateway setting")


DEFAULT_GROUPS = {
    "AI": "chatgpt.com,openai.com,oaistatic.com,oaiusercontent.com,oaistatsig.com,claude.ai,anthropic.com,gemini.google.com,aistudio.google.com,generativelanguage.googleapis.com,notebooklm.google.com,perplexity.ai,grok.com,x.ai,deepseek.com,poe.com,character.ai,elevenlabs.io,midjourney.com,suno.com",
    "Music": "spotify.com,scdn.co,spotifycdn.com,spotifycdn.net,spoti.fi,tospotify.com,soundcloud.com,sndcdn.com",
    "Development": "cursor.com,cursor.sh,cursorapi.com,githubcopilot.com,copilot.microsoft.com,windsurf.com,codeium.com,replit.com,vercel.com,lovable.dev,bolt.new",
    "Design and media": "canva.com,figma.com,adobe.com,behance.net,runwayml.com,leonardo.ai,heygen.com,capcut.com",
}


def settings():
    cfg = json.loads(Path("settings").read_text())
    if "link" in cfg:
        cfg["outbounds"] = [{"tag": "default", "link": cfg.pop("link")}]
        cfg.update(inbounds={"8443": "Main"}, rules=[], dnsRoute="", filename="VanessaVPN")
    cfg.setdefault(
        "groups", [dict(name=name, domains=domains) for name, domains in DEFAULT_GROUPS.items()]
    )
    return cfg


def transport(stream, q):
    network = stream["network"]
    host = q.get("host", "")
    path = q.get("path", "/")
    header = q.get("headerType", "none")
    if network == "tcp":
        check(header in ("none", "http"))
        if header == "http":
            request = dict(path=path.split(","))
            if host:
                request["headers"] = {"Host": host.split(",")}
            stream["tcpSettings"] = dict(header=dict(type="http", request=request))
    elif network in ("ws", "httpupgrade"):
        if "ed" in q:
            check(q["ed"].isdecimal())
            path += ("&" if "?" in path else "?") + "ed=" + q["ed"]
        stream[network + "Settings"] = dict(host=host, path=path)
    elif network == "grpc":
        check(q.get("mode", "gun") in ("gun", "multi", "single"))
        stream["grpcSettings"] = dict(
            serviceName=q.get("serviceName", path.lstrip("/")),
            authority=q.get("authority", host),
            multiMode=q.get("mode") == "multi",
        )
    elif network == "xhttp":
        opts = dict(host=host, path=path, mode=q.get("mode", "auto"))
        if "extra" in q:
            extra = json.loads(q["extra"])
            # Do not import arbitrary nested streams, file paths or socket settings.
            check(
                isinstance(extra, dict)
                and set(extra)
                <= {
                    "headers",
                    "xPaddingBytes",
                    "noGRPCHeader",
                    "noSSEHeader",
                    "scMaxEachPostBytes",
                    "scMinPostsIntervalMs",
                    "scStreamUpServerSecs",
                    "xmux",
                    "xPaddingObfsMode",
                    "xPaddingKey",
                    "xPaddingHeader",
                    "xPaddingPlacement",
                    "xPaddingMethod",
                    "uplinkHTTPMethod",
                    "sessionIDPlacement",
                    "sessionIDKey",
                    "seqPlacement",
                    "seqKey",
                }
            )
            opts["extra"] = extra
        stream["xhttpSettings"] = opts
    elif network == "kcp":
        stream["kcpSettings"] = {}
        if "seed" in q or header != "none":
            masks = [dict(type="mkcp-legacy", settings=dict(value=q.get("seed", "")))]
            if header != "none":
                masks.append(dict(type="mkcp-legacy", settings=dict(header=header, value=host)))
            stream["finalmask"] = dict(udp=masks)
    elif network == "hysteria":
        stream["hysteriaSettings"] = dict(version=2, auth=q.get("auth", ""))
    elif network == "xdrive":
        opts = json.loads(q.get("extra", "{}"))
        check(isinstance(opts, dict) and opts.get("service") in ("s3", "google-drive"))
        stream["xdriveSettings"] = opts
    else:
        raise ValueError("Unsupported VLESS transport")


def outbound(link):
    u = urlsplit(link.strip())
    check(
        u.scheme == "vless"
        and u.username
        and u.hostname
        and u.port
        and not u.password
        and u.path in ("", "/")
    )
    address = u.hostname.encode("idna").decode()
    if ":" in address:
        address = str(ipaddress.IPv6Address(address))
    else:
        check(re.fullmatch(r"[a-z0-9.-]{1,253}", address))
    pairs = parse_qsl(u.query, max_num_fields=64)
    check(all(not any(c in value for c in "\r\n\0") for _, value in pairs))
    q = dict(pairs)
    check(len(q) == len(pairs))
    check(
        set(q)
        <= set(
            "type network security encryption flow sni serverName alpn fp pbk publicKey sid shortId spx spiderX pqv pcs vcn ech headerType host path ed mode serviceName authority extra seed auth allowInsecure insecure".split()
        )
    )
    check(all(q.get(k, "0").lower() in ("0", "false") for k in ("allowInsecure", "insecure")))
    network = q.get("type", q.get("network", "tcp")).lower()
    network = {"raw": "tcp", "websocket": "ws", "splithttp": "xhttp", "mkcp": "kcp"}.get(
        network, network
    )
    security = q.get("security", "none").lower()
    check(security in ("none", "tls", "reality"))
    stream = dict(network=network, security=security)
    transport(stream, q)
    host = q.get("sni") or q.get("serverName") or address
    fp = q.get("fp", "chrome")
    if security == "tls":
        tls = dict(serverName=host, fingerprint=fp)
        if "alpn" in q:
            tls["alpn"] = [v.strip() for v in q["alpn"].split(",")]
        for key, field in [
            ("pcs", "pinnedPeerCertSha256"),
            ("vcn", "verifyPeerCertByName"),
            ("ech", "echConfigList"),
        ]:
            if key in q:
                tls[field] = q[key]
        stream["tlsSettings"] = tls
    elif security == "reality":
        key = q.get("pbk") or q.get("publicKey")
        check(key and network in ("tcp", "grpc", "xhttp"))
        stream["realitySettings"] = dict(
            serverName=host,
            fingerprint=fp,
            publicKey=key,
            shortId=q.get("sid", q.get("shortId", "")),
            spiderX=q.get("spx", q.get("spiderX", "/")),
            mldsa65Verify=q.get("pqv", ""),
        )
    user = dict(id=str(uuid.UUID(u.username)), encryption=q.get("encryption", "none"))
    if "flow" in q:
        check(q["flow"] in ("xtls-rprx-vision", "xtls-rprx-vision-udp443") and network == "tcp")
        user["flow"] = q["flow"]
    peer = dict(address=address, port=u.port, users=[user])
    return dict(protocol="vless", settings=dict(vnext=[peer]), streamSettings=stream)


def site(value):
    name = value.strip().rstrip(".").lower().encode("idna").decode()
    check(
        len(name) <= 253
        and all(re.fullmatch(r"[a-z0-9_-]{1,63}", part) for part in name.split("."))
    )
    return "domain:" + name


def bundled(name):
    asset = Path("/defaults") / name
    return asset if asset.is_file() else Path(name)


def iran(kind, directory=None):
    filename = kind + ".txt"
    source = bundled(filename) if directory is None else directory / filename
    lines = source.read_text().splitlines()
    check(len(lines) > 100)
    if kind == "iran-ip":
        return [str(ipaddress.IPv4Network(line)) for line in lines]
    return ["domain:ir"] + [site(line) for line in lines if not line.endswith(".ir")]


def dns_servers(value):
    servers = [str(ipaddress.IPv4Address(x.strip())) for x in value.split(",")]
    check(1 <= len(servers) <= 3)
    return servers


def validate_filename(value):
    check(re.fullmatch(r"[A-Za-z0-9_-][A-Za-z0-9_. -]{0,62}", value))


def compile_policy(cfg):
    ports = cfg["inbounds"]
    check(ports and set(ports) <= {str(i) for i in range(8443, 8451)})
    check(all(re.fullmatch(r"[\w -]{1,32}", name) and name.strip() for name in ports.values()))
    validate_filename(cfg["filename"])
    servers = dns_servers(cfg["dns"])
    outs = []
    tags = set()
    for item in cfg["outbounds"]:
        tag = item["tag"]
        check(re.fullmatch(r"[\w-]{1,32}", tag) and tag not in tags)
        tags.add(tag)
        if tag == "default" and not item["link"].strip():
            outs.append(dict(protocol="blackhole", tag=tag, settings={}))
        else:
            outs.append(dict(outbound(item["link"]), tag=tag))
    check(outs and outs[0]["tag"] == "default")
    if outs[0]["protocol"] == "blackhole":
        cfg["target"] = "No outbound configured"
    else:
        peer = outs[0]["settings"]["vnext"][0]
        cfg["target"] = f"{peer['address']}:{peer['port']}"
    groups = {}
    for group in cfg.get("groups", []):
        name = group["name"]
        check(re.fullmatch(r"[\w -]{1,48}", name) and name.strip() and name not in groups)
        domains = [site(v) for v in re.split(r"[,\s]+", group["domains"].strip()) if v]
        check(domains and all("." in d for d in domains))
        groups[name] = list(dict.fromkeys(domains))
    rules = []
    if cfg["dnsRoute"]:
        check(cfg["dnsRoute"] in tags)
        rules.append(dict(type="field", port="53", network="tcp,udp", outboundTag=cfg["dnsRoute"]))
    cache = {}
    for entry in cfg["rules"]:
        kind, port, tag = entry["kind"], entry["port"], entry["tag"]
        check(tag in tags and (not port or port in ports))
        rule = dict(type="field", outboundTag=tag)
        if port:
            rule["source"] = [f"10.{14 + int(port) - 8443}.0.0/24"]
        if kind.startswith("group:"):
            check(kind[6:] in groups)
            rule["domain"] = groups[kind[6:]]
        elif kind in ("iran-ip", "iran-sites"):
            if kind not in cache:
                cache[kind] = iran(kind)
            rule["ip" if kind == "iran-ip" else "domain"] = cache[kind]
        elif kind in ("sites", "ip"):
            values = entry["value"].split(",")
            if kind == "sites":
                rule["domain"] = [site(v) for v in values]
            else:
                rule["ip"] = [str(ipaddress.ip_network(v.strip())) for v in values]
        else:
            check(kind == "all")
            rule["network"] = "tcp,udp"
        rules.append(rule)
    ins = json.loads(bundled("inbounds.json").read_text())
    if cfg["rules"]:
        for inbound in ins:
            inbound["sniffing"]["routeOnly"] = True
    return (
        dict(
            log=dict(loglevel="warning"),
            inbounds=ins,
            outbounds=outs,
            routing=dict(domainStrategy="AsIs", rules=rules),
        ),
        "".join(f'push "dhcp-option DNS {s}"\n' for s in servers),
    )


def share_link(config):
    """Export a single panel-supported Xray VLESS outbound without discarding options."""
    from urllib.parse import urlencode

    check(isinstance(config, dict) and config.get("protocol") == "vless")
    peer = config["settings"]["vnext"][0]
    user = peer["users"][0]
    stream = config["streamSettings"]
    net = stream["network"]
    security = stream["security"]
    q = dict(type=net, security=security, encryption=user["encryption"])
    if user.get("flow"):
        q["flow"] = user["flow"]
    opts = stream.get(security + "Settings", {})
    for key, name in [
        ("serverName", "sni"),
        ("fingerprint", "fp"),
        ("publicKey", "pbk"),
        ("shortId", "sid"),
        ("spiderX", "spx"),
        ("mldsa65Verify", "pqv"),
        ("pinnedPeerCertSha256", "pcs"),
        ("verifyPeerCertByName", "vcn"),
        ("echConfigList", "ech"),
    ]:
        if opts.get(key):
            q[name] = opts[key]
    if "alpn" in opts:
        q["alpn"] = ",".join(opts["alpn"])
    t = stream.get(net + "Settings", {})
    if net == "tcp" and t:
        req = t["header"]["request"]
        q.update(
            headerType="http",
            path=",".join(req["path"]),
            host=",".join(req.get("headers", {}).get("Host", [])),
        )
    elif net in ("ws", "httpupgrade", "xhttp"):
        q.update(host=t["host"], path=t["path"])
        if net == "xhttp":
            q["mode"] = t["mode"]
            if "extra" in t:
                q["extra"] = json.dumps(t["extra"], separators=(",", ":"))
    elif net == "grpc":
        q.update(
            serviceName=t["serviceName"],
            authority=t["authority"],
            mode="multi" if t["multiMode"] else "gun",
        )
    elif net == "kcp" and "finalmask" in stream:
        masks = stream["finalmask"]["udp"]
        q["seed"] = masks[0]["settings"]["value"]
        if len(masks) > 1:
            q.update(headerType=masks[1]["settings"]["header"], host=masks[1]["settings"]["value"])
    elif net == "hysteria":
        q["auth"] = t["auth"]
    elif net == "xdrive":
        q["extra"] = json.dumps(t, separators=(",", ":"))
    host = peer["address"]
    if ":" in host:
        host = f"[{host}]"
    result = f"vless://{user['id']}@{host}:{peer['port']}?{urlencode(q)}"
    check(outbound(result) == config)
    return result
