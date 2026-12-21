import { isIP } from "node:net";
export const validHost = (s) =>
  typeof s === "string" &&
  s.length <= 253 &&
  /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(s);
export const validVPN = (s) =>
  validHost(s) || (typeof s === "string" && !s.includes("%") && !!isIP(s));
export function validatePorts(mapping, panel) {
  const ports = Object.values(mapping);
  if (
    !ports.length ||
    new Set(ports).size !== ports.length ||
    !Object.keys(mapping).every((k) => /^(844[3-9]|8450)$/.test(k)) ||
    !ports.every((p) => Number.isInteger(p) && p > 0 && p <= 65535 && p !== panel && p !== 80)
  )
    throw Error("Invalid port");
  return mapping;
}
export function ports(cfg, base) {
  return (
    cfg.publicPorts ??
    Object.fromEntries(
      Object.keys(cfg.inbounds || { 8443: "Main" }).map((k) => [k, base + Number(k) - 8443]),
    )
  );
}
export function render(src, mapping, panel) {
  validatePorts(mapping, panel);
  const pattern = /^    ports: .* # managed-inbounds$/gm;
  if (src.match(pattern)?.length !== 1) throw Error("Missing port mapping");
  return src.replace(
    pattern,
    "    ports: " +
      JSON.stringify(Object.entries(mapping).map(([k, v]) => v + ":" + k + "/tcp")) +
      " # managed-inbounds",
  );
}
export function envMap(text) {
  return Object.fromEntries(
    text
      .split("\n")
      .filter((x) => x.includes("="))
      .map((x) => x.split("=")),
  );
}
export function domains(text, { DOMAIN, VPN_DOMAIN }) {
  if (
    !(validHost(DOMAIN) || (envMap(text).SSL_MODE === "http" && DOMAIN === envMap(text).DOMAIN)) ||
    !validVPN(VPN_DOMAIN)
  )
    throw Error("Invalid domain");
  const old = envMap(text),
    aliases = new Set([...(old.SUB_DOMAINS || "").split(","), old.DOMAIN].filter(validHost));
  aliases.delete(DOMAIN);
  return [
    ...text
      .trim()
      .split("\n")
      .filter((l) => !/^(DOMAIN|VPN_DOMAIN|SUB_DOMAINS)=/.test(l)),
    "DOMAIN=" + DOMAIN,
    "VPN_DOMAIN=" + VPN_DOMAIN,
    "SUB_DOMAINS=" + [...aliases].sort().join(","),
    "",
  ].join("\n");
}
