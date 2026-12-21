import fs from "node:fs";
import net from "node:net";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { compile, check } from "../domain/routing.mjs";
import groups from "../domain/groups.mjs";
import { ports, validatePorts } from "../../shared/network.mjs";
export const { DOMAIN: domain, VPN_DOMAIN: vpnDomain = domain } = process.env;
export const panelPort = Number(process.env.PANEL_PORT || 9443),
  origin = new URL(
    (process.env.SSL_MODE === "http" ? "http" : "https") + "://" + domain + ":" + panelPort,
  ).origin;
export const now = () => Math.floor(Date.now() / 1000),
  read = (f) => fs.readFileSync(f, "utf8"),
  exists = fs.existsSync;
export function write(f, value) {
  const tmp = f + "." + randomBytes(8).toString("hex") + ".tmp";
  fs.writeFileSync(tmp, value, { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, f);
}
export const prefix = () => (exists("panel_path") ? read("panel_path").trim() : "");
export const publicPorts = (c) => ports(c, Number(process.env.VPN_BASE || 8443));
export function settings() {
  const cfg = JSON.parse(read("settings"));
  if ("link" in cfg) {
    Object.assign(cfg, {
      outbounds: [{ tag: "default", link: cfg.link }],
      inbounds: { 8443: "Main" },
      rules: [],
      dnsRoute: "",
      filename: "VanessaVPN",
    });
    delete cfg.link;
  }
  cfg.groups ??= Object.entries(groups).map(([name, domains]) => ({ name, domains }));
  return cfg;
}
export function command(bin, args, input) {
  return new Promise((resolve, reject) => {
    const child = execFile(bin, args, { timeout: 15000, maxBuffer: 1048576 }, (e, result) =>
      e ? reject(e) : resolve(result.trim()),
    );
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}
export const control = "/var/lib/vanessa-updates/";
export function request(message, reply = "accepted") {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection(control + "request.sock", () => socket.end(message));
    let result = "";
    socket.setTimeout(reply === "applied" ? 100000 : 8000, () => socket.destroy(Error()));
    socket
      .on("error", reject)
      .on("data", (b) => (result += b))
      .on("end", () => {
        if (result === reply) return resolve();
        if (reply === "accepted" && /^accepted:[a-f0-9]{48}$/.test(result))
          return resolve(result.slice(9));
        reject(Error());
      });
  });
}
export async function prepareConfig(cfg) {
  const mapping = validatePorts(publicPorts(cfg), panelPort);
  if (process.env.SSL_MODE === "proxy")
    check(!Object.values(mapping).includes(Number(process.env.PROXY_PORT)));
  if ((process.env.SSL_MODE || "auto") === "auto" && process.env.ACME_PORTS?.includes("443"))
    check(!Object.values(mapping).includes(443));
  check(Object.keys(mapping).join() === Object.keys(cfg.inbounds).join());
  const { options, config } = compile(cfg);
  const json = JSON.stringify(config);
  await command("/xray", ["run", "-test", "-c", "stdin:"], json);
  return { cfg, mapping, options, json };
}
export async function configure(cfg, mode = "", remap = false, step = () => {}) {
  const prepared = await prepareConfig(cfg);
  if (remap) step("ports");
  const { mapping } = prepared;
  if (remap) await request("ports:" + JSON.stringify(mapping), "applied");
  step("apply");
  applyConfig(prepared, mode);
}
export function applyConfig({ cfg, mapping, options, json }, mode) {
  write("options.conf", options);
  write("ports", Object.keys(mapping).join(" "));
  write(
    "public-ports",
    Object.entries(mapping)
      .map(([k, v]) => k + " " + v + "\n")
      .join(""),
  );
  write("current.json", json);
  write("settings", JSON.stringify(cfg));
  if (mode) write("reload", exists("reload") && read("reload") === "all" ? "all" : mode);
}
let lastLive;
export function live(c) {
  const key = Object.keys(c.inbounds).join();
  if (lastLive?.key === key && Date.now() - lastLive.time < 900) return lastLive;

  const online = new Map(),
    sessions = new Map();
  let healthy = true;
  for (const k of Object.keys(c.inbounds)) {
    try {
      const f = "status-" + k + ".log";
      check(Date.now() - fs.statSync(f).mtimeMs <= 10000);
      const lines = read(f).split("\n"),
        end = lines.indexOf("ROUTING TABLE");
      check(end >= 3);
      for (const l of lines.slice(3, end)) {
        const [name, , rx, tx] = l.split(",");
        sessions.set(name, (sessions.get(name) || 0) + 1);
        online.set(name, (online.get(name) || 0) + Number(rx) + Number(tx));
      }
    } catch {
      healthy = false;
    }
  }
  return (lastLive = { online, sessions, healthy, key, time: Date.now() });
}
export function disconnect(name, c) {
  check(/^[a-zA-Z0-9_-]{1,32}$/.test(name));
  for (const port of Object.keys(c.inbounds)) {
    const socket = net.createConnection("control-" + port + ".sock", () =>
      socket.write("kill " + name + "\nquit\n"),
    );
    socket.on("error", () => {}).setTimeout(1000, () => socket.destroy());
    socket.resume();
  }
}
export function profile(port, c) {
  check(Object.hasOwn(c.inbounds, port));
  return `client
dev tun
proto tcp-client
remote ${vpnDomain || domain} ${publicPorts(c)[port]}
resolv-retry infinite
persist-key
persist-tun
auth-user-pass
remote-cert-tls server
tls-version-min 1.2
<ca>
${read("pki/ca.crt").trim()}
</ca>
<cert>
${read("pki/shared.crt").trim()}
</cert>
<key>
${read("pki/shared.key").trim()}
</key>
`;
}
