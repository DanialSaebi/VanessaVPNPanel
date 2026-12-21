import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { domainToASCII } from "node:url";
import { isDeepStrictEqual } from "node:util";
export function check(value, status = 400) {
  if (!value) throw Object.assign(Error("Invalid request"), { status });
}
const networks = new Map(
  Object.entries({ raw: "tcp", websocket: "ws", splithttp: "xhttp", mkcp: "kcp" }),
);
const tlsFields = {
  pcs: "pinnedPeerCertSha256",
  vcn: "verifyPeerCertByName",
  ech: "echConfigList",
};
const extras =
  "headers xPaddingBytes noGRPCHeader noSSEHeader scMaxEachPostBytes scMinPostsIntervalMs scStreamUpServerSecs xmux xPaddingObfsMode xPaddingKey xPaddingHeader xPaddingPlacement xPaddingMethod uplinkHTTPMethod sessionIDPlacement sessionIDKey seqPlacement seqKey".split(
    " ",
  );
export function outbound(link) {
  const u = new URL(link.trim());
  check(u.protocol === "vless:" && !u.password && ["", "/"].includes(u.pathname) && +u.port > 0);
  const address = u.hostname.startsWith("[") ? u.hostname.slice(1, -1) : domainToASCII(u.hostname);
  check(isIP(address) === 6 || /^[a-z0-9.-]{1,253}$/.test(address));
  const id = u.username.toLowerCase();
  check(/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id));
  const q = Object.create(null);
  for (const [k, v] of u.searchParams) {
    if (!v) continue;
    check(
      "type network security encryption flow sni serverName alpn fp pbk publicKey sid shortId spx spiderX pqv pcs vcn ech headerType host path ed mode serviceName authority extra seed auth allowInsecure insecure"
        .split(" ")
        .includes(k) &&
        !(k in q) &&
        !/[\r\n\0]/.test(v),
    );
    q[k] = v;
  }
  for (const v of [q.allowInsecure, q.insecure]) check(!v || /^(0|false)$/i.test(v));
  const type = (q.type || q.network || "tcp").toLowerCase(),
    network = networks.get(type) || type,
    security = (q.security || "none").toLowerCase();
  const s = { network, security },
    host = q.host || "",
    path = q.path || "/",
    header = q.headerType || "none";
  switch (network) {
    case "tcp":
      check(["none", "http"].includes(header));
      if (header === "http")
        s.tcpSettings = {
          header: {
            type: "http",
            request: {
              path: path.split(","),
              ...(host ? { headers: { Host: host.split(",") } } : {}),
            },
          },
        };
      break;
    case "ws":
    case "httpupgrade":
      check(!q.ed || /^\d+$/.test(q.ed));
      s[network + "Settings"] = {
        host,
        path: path + (q.ed ? (path.includes("?") ? "&" : "?") + "ed=" + q.ed : ""),
      };
      break;
    case "grpc":
      check(["gun", "multi", "single"].includes(q.mode || "gun"));
      s.grpcSettings = {
        serviceName: q.serviceName || path.replace(/^\/+/, ""),
        authority: q.authority || host,
        multiMode: q.mode === "multi",
      };
      break;
    case "xhttp":
      s.xhttpSettings = { host, path, mode: q.mode || "auto" };
      if (q.extra) {
        const extra = JSON.parse(q.extra);
        check(extra?.constructor === Object && Object.keys(extra).every((k) => extras.includes(k)));
        s.xhttpSettings.extra = extra;
      }
      break;
    case "kcp":
      s.kcpSettings = {};
      if (q.seed || header !== "none") {
        const udp = [{ type: "mkcp-legacy", settings: { value: q.seed || "" } }];
        if (header !== "none") udp.push({ type: "mkcp-legacy", settings: { header, value: host } });
        s.finalmask = { udp };
      }
      break;
    case "hysteria":
      s.hysteriaSettings = { version: 2, auth: q.auth || "" };
      break;
    case "xdrive":
      s.xdriveSettings = JSON.parse(q.extra);
      check(["s3", "google-drive"].includes(s.xdriveSettings.service));
      break;
    default:
      check(false);
  }
  const serverName = q.sni || q.serverName || address,
    fingerprint = q.fp || "chrome";
  if (security === "tls") {
    s.tlsSettings = { serverName, fingerprint };
    if (q.alpn) s.tlsSettings.alpn = q.alpn.split(",").map((x) => x.trim());
    for (const [k, v] of Object.entries(tlsFields)) if (q[k]) s.tlsSettings[v] = q[k];
  } else if (security === "reality") {
    const publicKey = q.pbk || q.publicKey;
    check(publicKey && ["tcp", "grpc", "xhttp"].includes(network));
    s.realitySettings = {
      serverName,
      fingerprint,
      publicKey,
      shortId: q.sid || q.shortId || "",
      spiderX: q.spx || q.spiderX || "/",
      mldsa65Verify: q.pqv || "",
    };
  } else check(security === "none");
  const user = { id, encryption: q.encryption || "none" };
  if (q.flow) {
    check(network === "tcp" && /^xtls-rprx-vision(-udp443)?$/.test(q.flow));
    user.flow = q.flow;
  }
  return {
    protocol: "vless",
    settings: { vnext: [{ address, port: +u.port, users: [user] }] },
    streamSettings: s,
  };
}
export function shareLink(config) {
  const p = config.settings.vnext[0],
    u = p.users[0],
    s = config.streamSettings,
    type = s.network,
    security = s.security,
    t = s[type + "Settings"],
    a = s[security + "Settings"] || {};
  const q = { type, security, encryption: u.encryption };
  if (u.flow) q.flow = u.flow;
  for (const [k, v] of Object.entries({
    ...tlsFields,
    sni: "serverName",
    fp: "fingerprint",
    pbk: "publicKey",
    sid: "shortId",
    spx: "spiderX",
    pqv: "mldsa65Verify",
  }))
    if (a[v]) q[k] = a[v];
  if (a.alpn) q.alpn = a.alpn.join(",");
  if (type === "tcp" && t) {
    const r = t.header.request;
    Object.assign(q, {
      headerType: "http",
      path: r.path.join(","),
      host: r.headers?.Host?.join(",") || "",
    });
  }
  if (["ws", "httpupgrade", "xhttp"].includes(type)) {
    Object.assign(q, { host: t.host, path: t.path });
    if (t.mode) q.mode = t.mode;
    if (t.extra) q.extra = JSON.stringify(t.extra);
  }
  if (type === "grpc")
    Object.assign(q, {
      serviceName: t.serviceName,
      authority: t.authority,
      mode: t.multiMode ? "multi" : "gun",
    });
  if (type === "kcp" && s.finalmask) {
    const [seed, h] = s.finalmask.udp;
    q.seed = seed.settings.value;
    if (h) Object.assign(q, { headerType: h.settings.header, host: h.settings.value });
  }
  if (type === "hysteria") q.auth = t.auth;
  if (type === "xdrive") q.extra = JSON.stringify(t);
  const link =
    "vless://" +
    u.id +
    "@" +
    (p.address.includes(":") ? "[" + p.address + "]" : p.address) +
    ":" +
    p.port +
    "?" +
    new URLSearchParams(q);
  check(isDeepStrictEqual(outbound(link), config));
  return link;
}
export function filename(s) {
  check(typeof s === "string" && /^[a-zA-Z0-9_-][a-zA-Z0-9_. -]{0,62}$/.test(s));
  return s;
}
export function dns(s) {
  const list = s.split(",").map((x) => x.trim());
  check(list.length <= 3 && list.every((ip) => isIP(ip) === 4));
  return list;
}
function site(s) {
  s = s.trim().replace(/\.$/, "");
  check(!/[\s:/@?#%\\]/.test(s));
  const name = domainToASCII(s);
  check(name.length <= 253 && name.split(".").every((x) => /^[a-z0-9_-]{1,63}$/.test(x)));
  return "domain:" + name;
}
function cidr(s) {
  const [ip, p, ...extra] = s.trim().split("/"),
    family = isIP(ip),
    bits = family === 4 ? 32 : 128;
  check(
    family &&
      !extra.length &&
      !ip.includes("%") &&
      (p === undefined || (/^\d+$/.test(p) && +p <= bits)),
  );
  if (family === 4 && p !== undefined) {
    const n = ip.split(".").reduce((n, x) => n * 256 + Number(x), 0);
    check(n % 2 ** (32 - p) === 0);
  }
  return ip + "/" + (p ?? bits);
}
export function iran(kind, dir = "/defaults") {
  const lines = readFileSync(dir + "/" + kind + ".txt", "utf8")
    .trim()
    .split(/\r?\n/);
  check(lines.length > 100);
  return kind === "iran-ip"
    ? lines.map((v) => {
        check(isIP(v.split("/")[0]) === 4);
        return cidr(v);
      })
    : ["domain:ir", ...lines.filter((v) => !v.endsWith(".ir")).map(site)];
}
const bundled = {};
export function compile(c, dir = "/defaults") {
  const ports = Object.keys(c.inbounds);
  check(
    ports.length &&
      ports.every(
        (k) =>
          /^(844[3-9]|8450)$/.test(k) &&
          /^[\p{L}\p{N}_ -]{1,32}$/u.test(c.inbounds[k]) &&
          c.inbounds[k].trim(),
      ),
  );
  filename(c.filename);
  const options = dns(c.dns)
    .map((v) => 'push "dhcp-option DNS ' + v + '"\n')
    .join("");
  const tags = new Set(),
    groups = new Map(),
    rules = [],
    cache = dir === "/defaults" ? bundled : {};
  const outbounds = c.outbounds.map(({ tag, link }) => {
    check(typeof tag === "string" && /^[\p{L}\p{N}_-]{1,32}$/u.test(tag) && !tags.has(tag));
    tags.add(tag);
    return tag === "default" && !link.trim()
      ? { protocol: "blackhole", tag, settings: {} }
      : { ...outbound(link), tag };
  });
  check(outbounds[0]?.tag === "default");
  const peer = outbounds[0].settings.vnext?.[0];
  c.target = peer ? peer.address + ":" + peer.port : "No outbound configured";
  for (const { name, domains } of c.groups || []) {
    check(/^[\p{L}\p{N}_ -]{1,48}$/u.test(name) && name.trim() && !groups.has(name));
    const list = [
      ...new Set(
        domains
          .trim()
          .split(/[,\s]+/)
          .filter(Boolean)
          .map(site),
      ),
    ];
    check(list.length && list.every((d) => d.includes(".")));
    groups.set(name, list);
  }
  if (c.dnsRoute) {
    check(tags.has(c.dnsRoute));
    rules.push({ type: "field", port: "53", network: "tcp,udp", outboundTag: c.dnsRoute });
  }
  for (const { tag, kind, port, value } of c.rules) {
    check(tags.has(tag) && (!port || ports.includes(port)));
    const r = { type: "field", outboundTag: tag };
    if (port) r.source = ["10." + (14 + Number(port) - 8443) + ".0.0/24"];
    if (kind.startsWith("group:")) {
      r.domain = groups.get(kind.slice(6));
      check(r.domain);
    } else if (["iran-ip", "iran-sites"].includes(kind))
      r[kind === "iran-ip" ? "ip" : "domain"] = cache[kind] ??= iran(kind, dir);
    else if (kind === "sites") r.domain = value.split(",").map(site);
    else if (kind === "ip") r.ip = value.split(",").map(cidr);
    else {
      check(kind === "all");
      r.network = "tcp,udp";
    }
    rules.push(r);
  }
  const inbounds = JSON.parse(readFileSync(dir + "/inbounds.json"));
  if (c.rules.length) for (const i of inbounds) i.sniffing.routeOnly = true;
  return {
    options,
    config: {
      log: { loglevel: "warning" },
      inbounds,
      outbounds,
      routing: { domainStrategy: "AsIs", rules },
    },
  };
}
