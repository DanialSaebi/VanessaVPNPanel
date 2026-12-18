import fs from "node:fs";
import net from "node:net";
import { execFileSync } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { domains, envMap, ports, render } from "./network.mjs";
const read = (f) => fs.readFileSync(f, "utf8");
const run = (bin, args, timeout = 100000) =>
  execFileSync(bin, args, { timeout, stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" });
function save(f, value) {
  const tmp = f + "." + process.pid + ".new";
  fs.writeFileSync(tmp, value, { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, f);
}
const compose = "docker-compose.yml";
const env = () => envMap(read(".env"));
const docker = (...names) =>
  run("docker", [
    "compose",
    "up",
    "-d",
    "--wait",
    "--wait-timeout",
    "70",
    "--no-deps",
    "--no-build",
    "--pull",
    "never",
    ...names,
  ]);
const lock = (fd) =>
  execFileSync("flock", ["-n", "3"], { stdio: ["ignore", "ignore", "ignore", fd] });
async function network(raw, socket) {
  const fd = fs.openSync(".", "r");
  lock(fd);
  const domain = raw.startsWith("domains:"),
    payload = JSON.parse(raw.slice(domain ? 8 : 6));
  const file = domain ? ".env" : compose,
    old = read(file),
    settings = env(),
    panel = Number(settings.PANEL_PORT || 9443);
  const next = domain ? domains(old, payload) : render(old, payload, panel);
  const services = domain ? ["panel", "edge"] : ["openvpn"];
  if (domain) {
    socket.end("accepted");
    await delay(2000);
  } else {
    const current = ports(JSON.parse(read("data/settings")), Number(settings.VPN_BASE || 8443));
    for (const port of Object.values(payload))
      if (!Object.values(current).includes(port))
        await new Promise((ok, fail) => {
          const srv = net.createServer().on("error", fail);
          srv.listen(port, "0.0.0.0", () => srv.close(ok));
        });
  }
  save(file, next);
  try {
    docker(...services);
    if (domain && payload.DOMAIN !== settings.DOMAIN) {
      const host = payload.DOMAIN;
      run(
        "curl",
        [
          "-fsS",
          "--retry",
          "15",
          "--retry-all-errors",
          "--retry-delay",
          "3",
          "--max-time",
          "4",
          "--resolve",
          host + ":" + panel + ":127.0.0.1",
          "https://" + host + ":" + panel + "/favicon.svg",
        ],
        125000,
      );
    }
    if (!domain) socket.end("applied");
  } catch (e) {
    save(file, old);
    docker(...services);
    throw e;
  } finally {
    fs.closeSync(fd);
  }
}
async function handle() {
  const folder = "/var/lib/vanessa-updates/";
  const fd = fs.openSync(folder + "lock", "a");
  lock(fd);
  const socket = new net.Socket({ fd: 0, readable: true, writable: true, allowHalfOpen: true });
  socket.setTimeout(3000, () => socket.destroy());
  socket.on("error", () => {});
  const raw = await new Promise((resolve, reject) => {
    let s = "";
    socket
      .on("data", (b) => {
        s += b;
        if (s.length >= 1024) socket.destroy();
      })
      .on("end", () => resolve(s))
      .on("close", () => reject(Error()));
  });
  socket.setTimeout(0);
  if (raw.startsWith("ports:") || raw.startsWith("domains:")) return network(raw, socket);
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(raw) || raw === read("VERSION").trim())
    return socket.destroy();
  const report = (state) =>
    save(
      folder + "status",
      JSON.stringify({ version: raw, time: Math.floor(Date.now() / 1000), state }),
    );
  report("running");
  socket.end("accepted");
  await delay(100);
  try {
    const item = JSON.parse(
      run("curl", [
        "-fsS",
        "--max-time",
        "15",
        "https://api.github.com/repos/DanialSaebi/VanessaVPNPanel/releases/tags/v" + raw,
      ]),
    );
    if (item.draft || item.prerelease || item.tag_name !== "v" + raw) throw Error();
    execFileSync("/bin/sh", ["/usr/local/lib/vanessa/menu.sh", "--update", "--version", raw], {
      stdio: ["ignore", "inherit", "inherit"],
      env: { ...process.env, HOME: "/root" },
    });
    report("success");
  } catch {
    report("failed");
    throw Error();
  }
}
const registry = "/etc/vanessa-panel.path";
if (process.argv[2] === "render") {
  const c = JSON.parse(read("data/settings"));
  save(
    process.argv[3],
    render(
      read(process.argv[3]),
      ports(c, Number(env().VPN_BASE || 8443)),
      Number(env().PANEL_PORT || 9443),
    ),
  );
} else {
  process.chdir(fs.existsSync(registry) ? read(registry).trim() : "/opt/VanessaVPNPanel");
  handle().catch(() => {
    console.error("Management operation failed");
    process.exit(1);
  });
}
