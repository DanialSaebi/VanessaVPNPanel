import { isIP } from "node:net";
import { createPrivateKey, X509Certificate } from "node:crypto";
import { validHost, validVPN, envMap } from "./network.mjs";
export const modes = ["auto", "proxy", "existing", "custom", "http"];
export const localHost = (s) => validHost(s) || isIP(s) === 4 || s === "localhost";
export const validPort = (n) => Number.isInteger(n) && n > 0 && n <= 65535;
export function access(e) {
  const mode = e.SSL_MODE || "auto",
    host = e.DOMAIN,
    port = Number(e.PANEL_PORT || 9443),
    backend = Number(e.PROXY_PORT || 8080),
    publicHTTP = e.HTTP_PUBLIC === "1",
    challenges = e.ACME_PORTS || "80";
  if (
    !modes.includes(mode) ||
    !(mode === "http" ? localHost(host) : validHost(host)) ||
    !validPort(port) ||
    !validPort(backend) ||
    !["80", "443", "80,443"].includes(challenges) ||
    (mode === "auto" && port === 80)
  )
    throw Error("Invalid access settings");
  if (mode === "proxy" && port === backend) throw Error("Proxy loop");
  const proto = mode === "http" ? "http" : "https";
  const origin = new URL(proto + "://" + host + ":" + port).origin;
  return { mode, host, port, backend, publicHTTP, challenges, origin };
}
export function bindings(a) {
  const { mode, port, backend, publicHTTP, challenges } = a;
  if (mode === "proxy") return ["127.0.0.1:" + backend + ":9443"];
  const result = [(mode === "http" && !publicHTTP ? "127.0.0.1:" : "") + port + ":9443"];
  if (mode === "auto") {
    if (challenges.split(",").includes("80")) result.push("80:80");
    if (port !== 443 && challenges.includes("443")) result.push("443:9443");
  }
  return result;
}
export function edgePorts(src, a) {
  const re = /^    ports: .* # managed-edge$/gm;
  if (src.match(re)?.length !== 1) throw Error("Missing edge mapping");
  return src.replace(re, "    ports: " + JSON.stringify(bindings(a)) + " # managed-edge");
}
export function setAccess(text, d) {
  if (
    !modes.includes(d.mode) ||
    !validPort(d.port) ||
    !validPort(d.backend) ||
    !(d.mode === "http" ? localHost(d.host) : validHost(d.host)) ||
    !["80", "443", "80,443"].includes(d.challenges)
  )
    throw Error("Invalid access options");
  const old = envMap(text),
    aliases = new Set([...(old.SUB_DOMAINS || "").split(","), old.DOMAIN].filter(validHost));
  aliases.delete(d.host);
  const values = {
    DOMAIN: d.host,
    ...(!old.VPN_DOMAIN && validVPN(old.DOMAIN) ? { VPN_DOMAIN: old.DOMAIN } : {}),
    SSL_MODE: d.mode,
    PANEL_PORT: d.port,
    PROXY_PORT: d.backend,
    HTTP_PUBLIC: d.publicHTTP === true ? 1 : 0,
    ACME_PORTS: d.challenges,
    SUB_DOMAINS: [...aliases].join(","),
  };
  const next = text
    .split("\n")
    .filter((l) => l && !Object.hasOwn(values, l.split("=")[0]))
    .concat(
      Object.entries(values).map(([k, v]) => k + "=" + v),
      "",
    )
    .join("\n");
  access(envMap(next));
  return next;
}
export function verifyPair(host, cert, key) {
  if (
    !validHost(host) ||
    typeof cert !== "string" ||
    typeof key !== "string" ||
    !cert.startsWith("-----BEGIN CERTIFICATE-----") ||
    !/^-{5}BEGIN (?:EC |RSA )?PRIVATE KEY-----/.test(key) ||
    key.includes("ENCRYPTED")
  )
    throw Error("Invalid certificate files");
  const x = new X509Certificate(cert);
  if (
    !x.checkHost(host) ||
    Date.parse(x.validFrom) > Date.now() ||
    Date.parse(x.validTo) <= Date.now() ||
    !x.checkPrivateKey(createPrivateKey(key))
  )
    throw Error("Check certificate dates, domain and private key");
  return x;
}
export function proxyExample(host, backend) {
  return (
    "location / {\n  proxy_pass http://127.0.0.1:" +
    backend +
    ";\n  proxy_set_header Host $http_host;\n  proxy_set_header X-Forwarded-Proto https;\n  proxy_buffering off;\n}\n# Caddy\n" +
    host +
    " {\n  reverse_proxy 127.0.0.1:" +
    backend +
    "\n}\n# Traefik dynamic YAML\nhttp:\n  routers:\n    vanessa:\n      rule: Host(`" +
    host +
    "`)\n      service: vanessa\n      tls: {}\n  services:\n    vanessa:\n      loadBalancer:\n        servers:\n          - url: http://127.0.0.1:" +
    backend
  );
}
export function caddy(e) {
  const { host, mode, challenges } = access(e);
  const plain = ["http", "proxy"].includes(mode);
  let config = plain
    ? "{\n auto_https off\n}\n"
    : mode === "auto"
      ? "{\n https_port 9443\n auto_https disable_redirects\n}\n"
      : "{\n https_port 9443\n auto_https off\n}\n";
  const aliases = (e.SUB_DOMAINS || "").split(",").filter((v) => validHost(v) && v !== host);
  for (const h of new Set([host, ...aliases])) {
    config += (plain ? "http" : "https") + "://" + h + ":9443 {\n";
    if (mode === "auto") {
      const off =
        challenges === "80"
          ? "disable_tlsalpn_challenge"
          : challenges === "443"
            ? "disable_http_challenge"
            : "";
      if (off) config += " tls {\n  issuer acme {\n   " + off + "\n  }\n }\n";
    } else if (!plain) config += " tls /data/identity.crt /data/identity.key\n";
    if (h === host) config += " encode gzip\n reverse_proxy panel:8080\n";
    else
      config +=
        " @sub path /host-activity /sub/* /assets/version.js /assets/account.css /assets/account.js /favicon.svg\n reverse_proxy @sub panel:8080\n respond 404\n";
    config += "}\n";
  }
  return config;
}
