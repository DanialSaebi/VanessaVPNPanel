import { updateDiagnostic } from "./update-errors.mjs";
import { access, edgePorts, setAccess, bindings, verifyPair } from "./access.mjs";
import { identity, existing, chooseChallenges, syncCertificate, reload } from "./certificates.mjs";
import fs from "node:fs";
import net from "node:net";
import { randomBytes } from "node:crypto";
import { createInterface } from "node:readline";
import { once } from "node:events";
import { spawn, execFileSync } from "node:child_process";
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
function hostJob(file, version) {
  const id = randomBytes(24).toString("hex"),
    events = [];
  function report(state, stage, failure) {
    const time = Math.floor(Date.now() / 1000);
    if (stage) events.push({ stage, time });
    save(file, JSON.stringify({ id, version, events, state, time, failure }));
  }
  return {
    id,
    step: (stage) => report("running", stage),
    end: (state, failure) => report(state, undefined, failure),
  };
}

// Keep raw command errors in the journal and publish only classified failures.
async function install(raw, step, diagnostic) {
  const proc = spawn("/bin/sh", ["/usr/local/lib/vanessa/menu.sh", "--update", "--version", raw], {
    stdio: ["ignore", "inherit", "pipe", "pipe"],
    env: { ...process.env, HOME: "/root", VANESSA_PROGRESS: "1" },
  });
  let tail = "";
  proc.stderr.on("data", (chunk) => {
    process.stderr.write(chunk);
    const message = tail + chunk.toString();
    diagnostic.stderr(message);
    tail = message.slice(-120);
  });
  const result = once(proc, "close").catch(() => [1]);
  const stages = new Set([
    "image",
    "bundle",
    "prepare",
    "snapshot",
    "preview",
    "gateway",
    "switch",
    "https",
    "vpn",
    "manager",
    "rollback",
    "reverted",
    "recovery",
  ]);
  for await (const line of createInterface({ input: proc.stdio[3] })) {
    tail = "";
    diagnostic.marker(line);
    if (stages.has(line)) step(line);
  }
  const [code] = await result;
  if (code !== 0) throw Object.assign(Error(), { status: code });
}
async function network(raw, socket, job) {
  const fd = fs.openSync(".", "r");
  lock(fd);
  const domain = raw.startsWith("domains:"),
    payload = JSON.parse(raw.slice(domain ? 8 : 6));
  const file = domain ? ".env" : compose,
    old = read(file),
    settings = env(),
    panel = Number(settings.PANEL_PORT || 9443);
  const next = domain ? domains(old, payload) : render(old, payload, panel);
  if (domain && settings.DOMAIN !== payload.DOMAIN && access(settings).mode !== "auto")
    throw Error("Use SSL Manager");
  const services = domain ? ["panel", "edge"] : ["openvpn"];
  if (domain) {
    job.step("domains");
    socket.end("accepted:" + job.id);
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
    job?.step("restart");
    docker(...services);
    if (domain && payload.DOMAIN !== settings.DOMAIN && access(settings).mode === "auto") {
      job.step("tls");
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
    job?.step("rollback");
    save(file, old);
    docker(...services);
    job?.step("reverted");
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
        if (s.length >= 196608) socket.destroy();
      })
      .on("end", () => resolve(s))
      .on("close", () => reject(Error()));
  });
  socket.setTimeout(0);
  if (raw.startsWith("ports:")) return network(raw, socket);
  if (raw.startsWith("domains:") || raw.startsWith("ssl:")) {
    const job = hostJob(folder + "domains");
    try {
      if (raw.startsWith("ssl:")) await ssl(JSON.parse(raw.slice(4)), socket, job);
      else await network(raw, socket, job);
      job.end("success");
    } catch (e) {
      job.end("failed");
      socket.destroy();
      throw e;
    }
    return;
  }
  if (!/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(raw) || raw === read("VERSION").trim())
    return socket.destroy();
  const job = hostJob(folder + "status", raw);
  const diagnostic = updateDiagnostic();
  job.step("release");
  socket.end("accepted:" + job.id);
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
    job.step("dependencies");
    diagnostic.marker("dependencies");
    await install(raw, job.step, diagnostic);
    job.end("success");
  } catch (e) {
    job.end("failed", diagnostic.failure(e.status));
    throw Error();
  }
}
const registry = "/etc/vanessa-panel.path";
if (process.argv[2] === "render") {
  const c = JSON.parse(read("data/settings"));
  save(
    process.argv[3],
    render(
      edgePorts(read(process.argv[3]), access(env())),
      ports(c, Number(env().VPN_BASE || 8443)),
      Number(env().PANEL_PORT || 9443),
    ),
  );
} else {
  process.chdir(fs.existsSync(registry) ? read(registry).trim() : "/opt/VanessaVPNPanel");
  if (process.argv[2] === "sync") {
    const fd = fs.openSync(".", "r");
    lock(fd);
    syncCertificate();
    fs.closeSync(fd);
  } else
    handle().catch(() => {
      console.error("Management operation failed");
      process.exit(1);
    });
}

async function ssl(d, socket, job) {
  const fd = fs.openSync(".", "r");
  lock(fd);
  const before = env(),
    a = access(before);
  const files = [".env", compose, "tls/identity.crt", "tls/identity.key"];
  const old = files.map((f) => (fs.existsSync(f) ? read(f) : null));
  let changed = false;
  try {
    job.step("domains");
    if (d.action === "reload") {
      job.step("tls");
      syncCertificate(true);
      socket.end("accepted:" + job.id);
      return;
    }
    const vpn = Object.values(
      ports(JSON.parse(read("data/settings")), Number(before.VPN_BASE || 8443)),
    );
    const challenges = d.mode === "auto" ? await chooseChallenges(a, vpn, d.port) : "80";
    const next = setAccess(old[0], { ...d, challenges }),
      b = access(envMap(next));
    if (b.mode === "http" && !b.publicHTTP && !["localhost", "127.0.0.1"].includes(b.host))
      throw Error();
    if (b.mode === "proxy" && b.port === b.backend) throw Error();
    if (vpn.includes(b.port) || bindings(b).some((x) => vpn.includes(+x.split(":").at(-2))))
      throw Error();
    const yaml = edgePorts(old[1], b);
    const pair = b.mode === "existing" ? existing(b.host) : b.mode === "custom" ? d : null;
    if (pair) verifyPair(b.host, pair.cert, pair.key);
    changed = true;
    if (pair) identity(b.host, pair);
    socket.end("accepted:" + job.id);
    await delay(1200);
    job.step("restart");
    save(".env", next);
    save(compose, yaml);
    docker("panel", "edge");
    if (pair) syncCertificate(true);
    job.step("tls");
    const local = b.mode === "proxy" ? b.backend : b.port;
    const plain = ["http", "proxy"].includes(b.mode);
    const args = [
      "-fsS",
      "--retry",
      "14",
      "--retry-all-errors",
      "--retry-delay",
      "3",
      "--max-time",
      "4",
      "--noproxy",
      "*",
      "--resolve",
      b.host + ":" + local + ":127.0.0.1",
    ];
    if (b.mode === "custom") args.push("--cacert", "tls/identity.crt");
    run(
      "curl",
      [...args, (plain ? "http" : "https") + "://" + b.host + ":" + local + "/favicon.svg"],
      125000,
    );
    if (!pair) for (const f of files.slice(2)) fs.rmSync(f, { force: true });
    if (b.mode === "proxy")
      run("curl", [
        "-fsS",
        "--max-time",
        "10",
        "--resolve",
        b.host + ":" + b.port + ":127.0.0.1",
        b.origin + "/favicon.svg",
      ]);
  } catch (error) {
    if (changed) {
      job.step("rollback");
      files.forEach((f, i) => (old[i] === null ? fs.rmSync(f, { force: true }) : save(f, old[i])));
      docker("panel", "edge");
      reload();
      job.step("reverted");
    }
    throw error;
  } finally {
    fs.closeSync(fd);
  }
}
