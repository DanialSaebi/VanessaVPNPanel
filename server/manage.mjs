import {
  access,
  setAccess,
  edgePorts,
  localHost,
  modes,
  proxyExample,
  validPort,
  verifyPair,
} from "./access.mjs";
import { available, existing, identity, chooseChallenges } from "./certificates.mjs";
import { envMap, validHost, validVPN } from "./network.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { scryptSync, randomBytes, createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
const src = path.dirname(fileURLToPath(import.meta.url)),
  registry = "/etc/vanessa-panel.path",
  standard = "/opt/VanessaVPNPanel";
const run = (bin, ...args) => execFileSync(bin, args, { stdio: "inherit" });
const compose = (...args) => run("docker", "compose", ...args);
const check = (value, reason = "Invalid installation") => {
  if (!value) throw Error(reason);
};
const read = (f) => fs.readFileSync(f, "utf8");
function ask(label, fallback = "", valid = () => true) {
  for (;;) {
    process.stdout.write(label + (fallback ? " [" + fallback + "]" : "") + ": ");
    const buf = Buffer.alloc(1),
      bytes = [];
    for (;;) {
      check(fs.readSync(0, buf, 0, 1, null) > 0, "Cancelled");
      if (buf[0] === 10) break;
      bytes.push(buf[0]);
    }
    const value = Buffer.from(bytes).toString().trim() || fallback;
    if (valid(value)) return value;
    console.log("Invalid value. Try again.");
  }
}
async function install(target) {
  check(process.arch === "x64" && fs.existsSync("/dev/net/tun"), "Linux amd64 with TUN required");
  check(
    target === src
      ? !fs.existsSync(".env") && !fs.existsSync("data/admin")
      : !fs.existsSync(target),
    "Existing installation. Use Update.",
  );
  const [http, tls] = await Promise.all([available(80), available(443)]);
  console.log(
    "SSL & access · TCP 80 " + (http ? "free" : "busy") + " · TCP 443 " + (tls ? "free" : "busy"),
  );
  console.log(
    "1 Automatic HTTPS   2 External reverse proxy   3 Certbot   4 Custom PEM   5 HTTP only",
  );
  const mode =
    modes[Number(ask("Access mode", http || tls ? "1" : "2", (v) => /^[1-5]$/.test(v))) - 1];
  const domain = ask(
    mode === "http" ? "Panel hostname or IPv4" : "Panel domain",
    mode === "http" ? "127.0.0.1" : "",
    mode === "http" ? localHost : validHost,
  ).toLowerCase();
  const vpn = ask(
    "OpenVPN host or IP (separate DNS-only hostname recommended)",
    validVPN(domain) && domain !== "127.0.0.1" ? domain : "",
    validVPN,
  ).toLowerCase();
  const port = (v) => /^\d+$/.test(v) && validPort(+v) && +v !== 80;
  const panel = Number(
    ask("Public panel port", mode === "proxy" ? "443" : mode === "http" ? "8080" : "9443", port),
  );
  const backend =
    mode === "proxy"
      ? Number(ask("Loopback HTTP port", "8080", (v) => port(v) && +v !== panel))
      : 8080;
  const base = Number(
    ask(
      "OpenVPN TCP port",
      "8443",
      (v) => port(v) && +v !== panel && (mode !== "proxy" || +v !== backend),
    ),
  );
  for (const p of [mode === "proxy" ? backend : panel, base])
    check(await available(p), "TCP " + p + " unavailable");
  const challenges = mode === "auto" ? await chooseChallenges(null, [base], panel) : "80";
  if (mode === "auto")
    console.log("Forward public TCP " + challenges + " to this server for ACME.");
  if (mode === "proxy") console.log(proxyExample(domain, backend));
  let publicHTTP = false,
    pair;
  if (mode === "http") {
    console.log(
      "WARNING: HTTP exposes credentials and subscriptions. Use loopback with an SSH tunnel or a trusted private network.",
    );
    publicHTTP =
      ask("Type EXPOSE to listen on all interfaces, or Enter for loopback only") === "EXPOSE";
    check(
      publicHTTP || ["127.0.0.1", "localhost"].includes(domain),
      "Use 127.0.0.1 for loopback access.",
    );
  }
  if (mode === "existing") pair = existing(domain);
  if (mode === "custom")
    pair = { cert: read(ask("Full chain PEM file")), key: read(ask("Private key PEM file")) };
  if (pair) verifyPair(domain, pair.cert, pair.key);
  const config = setAccess(
    "VPN_DOMAIN=" +
      vpn +
      "\nVPN_BASE=" +
      base +
      "\nPG_BUFFERS=" +
      (Number(read("/proc/meminfo").match(/MemTotal:\s+(\d+)/)[1]) < 1500000 ? "32MB" : "64MB"),
    { host: domain, mode, port: panel, backend, challenges, publicHTTP },
  );
  const a = access(envMap(config));
  const prefix = ask(
    "Panel path",
    "/",
    (v) => v.length <= 128 && /^(\/|\/?[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\/?)$/.test(v),
  ).replace(/^\/|\/$/g, "");
  if (!/^y(es)?$/i.test(ask("Install?", "N"))) return;
  if (target !== src) fs.cpSync(src, target, { recursive: true, errorOnExist: true, force: false });
  process.chdir(target);
  for (const name of ["data", "tls"]) fs.mkdirSync(name, { recursive: true, mode: 0o700 });
  run("sh", "build.sh");
  if (pair) identity(domain, pair);
  fs.writeFileSync(".env", config, { flag: "wx" });
  fs.writeFileSync("docker-compose.yml", edgePorts(read("docker-compose.yml"), a));
  fs.writeFileSync("data/panel_path", prefix ? "/" + prefix : "");
  start();
  for (let i = 0; i < 60; i++) {
    if (fs.existsSync("data/initial") && fs.existsSync("data/current.json")) {
      console.log(
        a.origin +
          "/" +
          (prefix ? prefix + "/" : "") +
          "\nUsername: admin\nTemporary password: " +
          read("data/initial"),
      );
      return;
    }
    await delay(1000);
  }
  throw Error("Check docker compose logs --tail 30");
}
function start() {
  run("sh", "setup-updates.sh");
  run("sh", "menu.sh", "--install-command");
  compose("up", "-d", "--wait", "--wait-timeout", "120", "--pull", "never");
}
function reset() {
  check(process.stdin.isTTY && fs.existsSync("data/admin"));
  if (ask("Type RESET to sign out all administrators and reset access") !== "RESET") return;
  const name = ask("New username", "admin", (s) => /^[a-zA-Z0-9_.-]{1,32}$/.test(s));
  const saved = execFileSync("stty", ["-g"], { stdio: ["inherit", "pipe", "inherit"] })
    .toString()
    .trim();
  const restore = () => run("stty", saved);
  process.once("SIGINT", () => {
    restore();
    process.exit(130);
  });
  let pw;
  try {
    run("stty", "-echo");
    pw = ask("New password (14–128 characters)");
    check(
      pw.length >= 14 && pw.length <= 128 && pw === ask("\nRepeat password"),
      "Invalid or mismatched password",
    );
  } finally {
    restore();
    console.log();
  }
  const salt = randomBytes(24).toString("hex"),
    digest = scryptSync(pw, salt, 64, { N: 32768, maxmem: 67108864 }).toString("hex");
  const tmp = "data/.admin-" + randomBytes(12).toString("hex");
  fs.writeFileSync(tmp, name + ":" + salt + ":" + digest, { flag: "wx" });
  compose("stop", "panel");
  try {
    fs.renameSync(tmp, "data/admin");
    fs.rmSync("data/initial", { force: true });
  } finally {
    compose("start", "panel");
  }
}
function connect() {
  const root = process.cwd(),
    registered = fs.existsSync(registry)
      ? read(registry).trim()
      : fs.existsSync(standard + "/.env")
        ? standard
        : null;
  check(!registered || registered === root, "Another installation is registered");
  check(/^\/[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_./-]+$/.test(root));
  for (let dir = root; ; dir = path.dirname(dir)) {
    const s = fs.statSync(dir);
    check(!s.uid && !(s.mode & 0o022), "Require root-owned directory and protected parents");
    if (dir === "/") break;
  }
  const files = fs.readdirSync(src).filter((f) => !["connect.sh", "latest"].includes(f));
  for (const name of fs.readdirSync(root)) {
    const s = fs.lstatSync(name);
    if (["tls", "data", "postgres"].includes(name)) check(s.isDirectory());
    else
      check(
        s.isFile() &&
          s.nlink === 1 &&
          !s.uid &&
          !(s.mode & 0o022) &&
          (["docker-compose.yml", ".env"].includes(name) || (registered && files.includes(name))),
        "Unexpected or unprotected file " + name,
      );
  }
  const env = read(".env");
  check(
    /^DOMAIN=[a-zA-Z0-9.-]+$/m.test(env) &&
      env
        .split("\n")
        .every(
          (l) =>
            !l ||
            l.startsWith("#") ||
            /^(DOMAIN|VPN_DOMAIN|SUB_DOMAINS|PANEL_PORT|VPN_BASE|VPN_RANGE|SSL_MODE|HTTP_PUBLIC|PG_BUFFERS|PROXY_PORT|ACME_PORTS)=[a-zA-Z0-9.,:-]*$/.test(
              l,
            ),
        ),
  );
  const old = read("docker-compose.yml"),
    next = read(src + "/docker-compose.yml");
  check(
    old === next ||
      read(src + "/compose-hashes")
        .trim()
        .split("\n")
        .includes(createHash("sha256").update(old).digest("hex")),
    "Use an official Compose file",
  );
  if (!registered) fs.writeFileSync(registry, root + "\n", { flag: "wx" });
  try {
    if (old !== next && fs.existsSync("data/settings")) return run("sh", src + "/update.sh", root);
    run("sh", src + "/build.sh");
    for (const name of files) fs.copyFileSync(path.join(src, name), name);
    start();
  } catch (e) {
    if (!registered && !fs.existsSync("VERSION")) fs.rmSync(registry);
    throw e;
  }
}
process.umask(0o077);
try {
  check(process.getuid() === 0, "Root required");
  if (process.argv[2] === "reset") reset();
  else if (process.argv[2] === "connect") connect();
  else await install(process.argv[3]);
} catch (e) {
  console.error(e.status ? "Management command failed" : e.message);
  process.exitCode = 1;
}
