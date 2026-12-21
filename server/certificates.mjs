import fs from "node:fs";
import net from "node:net";
import { execFileSync } from "node:child_process";
import { access, bindings, verifyPair } from "./access.mjs";
import { validHost, envMap } from "./network.mjs";
export const read = (file) => fs.readFileSync(file, "utf8");
export const available = (port) =>
  new Promise((resolve) => {
    const s = net.createServer().on("error", () => resolve(false));
    s.listen(port, "0.0.0.0", () => s.close(() => resolve(true)));
  });
export async function chooseChallenges(previous, vpn, port) {
  const owned = previous ? bindings(previous).map((s) => Number(s.split(":").at(-2))) : [];
  const result = [];
  for (const p of [80, 443])
    if (!vpn.includes(p) && (p === port || owned.includes(p) || (await available(p))))
      result.push(p);
  if (!result.length) throw Error("TCP 80 and 443 are busy. Choose a proxy or certificate.");
  return result.join(",");
}
export function existing(host) {
  if (!validHost(host)) throw Error("Invalid domain");
  const base = "/etc/letsencrypt/live/" + host + "/";
  return { cert: read(base + "fullchain.pem"), key: read(base + "privkey.pem") };
}
export function replace(file, value) {
  const temp = file + "." + process.pid + ".new";
  fs.writeFileSync(temp, value, { flag: "wx", mode: 0o600 });
  fs.renameSync(temp, file);
}
export function identity(host, { cert, key }) {
  verifyPair(host, cert, key);
  replace("tls/identity.crt", cert);
  replace("tls/identity.key", key);
}
export function reload() {
  execFileSync(
    "docker",
    [
      "compose",
      "exec",
      "-T",
      "edge",
      "caddy",
      "reload",
      "--force",
      "--config",
      "/tmp/Caddyfile",
      "--adapter",
      "caddyfile",
    ],
    { timeout: 30000, stdio: "ignore" },
  );
}
export function syncCertificate(force = false) {
  const a = access(envMap(read(".env")));
  if (a.mode !== "existing") {
    if (force) reload();
    return;
  }
  const pair = existing(a.host);
  if (!force && read("tls/identity.crt") === pair.cert) return;
  const old = { cert: read("tls/identity.crt"), key: read("tls/identity.key") };
  try {
    identity(a.host, pair);
    reload();
  } catch (error) {
    replace("tls/identity.crt", old.cert);
    replace("tls/identity.key", old.key);
    throw error;
  }
}
