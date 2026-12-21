import os from "node:os";
import fs from "node:fs";
import tls from "node:tls";
import { read, write, exists, now, domain } from "./gateway.mjs";
const history = [];
let last,
  metrics = {},
  cert,
  certTime = 0;
export const logs = () => (exists("activity.json") ? JSON.parse(read("activity.json")) : []);
export function audit(action, result, user) {
  try {
    const list = logs();
    const event = { time: now(), action, result, user };
    if (
      list[0]?.action === action &&
      list[0].result === result &&
      list[0].user === user &&
      event.time - list[0].time < 10
    ) {
      event.count = (list.shift().count || 1) + 1;
    }
    write("activity.json", JSON.stringify([event, ...list.slice(0, 199)]));
  } catch {
    console.error("Activity log unavailable");
  }
}
function sample() {
  try {
    const cpu = os
      .cpus()
      .reduce(
        ([idle, total], c) => [
          idle + c.times.idle,
          total + Object.values(c.times).reduce((a, b) => a + b, 0),
        ],
        [0, 0],
      );
    const disk = fs.statfsSync("."),
      time = now();
    const [ts, rx, tx] = exists("gateway-sample")
      ? read("gateway-sample").trim().split(" ").map(Number)
      : [0, 0, 0];
    const available =
      Number(read("/proc/meminfo").match(/MemAvailable:\s+(\d+)/)?.[1]) * 1024 || os.freemem();
    const pct = (n) => Math.min(100, Math.max(0, Math.round(n * 100)));
    metrics = {
      time,
      cpu: last ? pct(1 - (cpu[0] - last.cpu[0]) / Math.max(1, cpu[1] - last.cpu[1])) : null,
      ram: pct(1 - available / os.totalmem()),
      disk: pct(1 - disk.bavail / disk.blocks),
      uptime: Math.floor(os.uptime()),
      gateway: time - ts < 20,
    };
    if (last && ts > last.ts && last.ts && metrics.gateway) {
      history.push({
        time,
        down: Math.max(0, tx - last.tx) / (ts - last.ts),
        up: Math.max(0, rx - last.rx) / (ts - last.ts),
      });
      if (history.length > 180) history.shift();
    }
    last = { cpu, ts, rx, tx };
  } catch {
    metrics = {};
  }
}
export function monitor() {
  sample();
  setInterval(sample, 5000).unref();
}
export function snapshotMetrics() {
  return { metrics, history };
}
export function certificate(force = false) {
  if (["http", "proxy"].includes(process.env.SSL_MODE)) return null;
  if (!force && certTime > Date.now()) return cert;
  certTime = Date.now() + 30000;
  cert = new Promise((resolve) => {
    const client = tls.connect(
      { host: "edge", port: 9443, servername: domain, rejectUnauthorized: false },
      () => {
        const x = client.getPeerCertificate();
        resolve(
          x?.valid_to
            ? {
                issuer: x.issuer?.O || x.issuer?.CN,
                from: Date.parse(x.valid_from),
                to: Date.parse(x.valid_to),
                trusted: client.authorized,
                subject: x.subject?.CN,
              }
            : null,
        );
        client.destroy();
      },
    );
    client.setTimeout(2500, () => client.destroy());
    client.on("error", () => resolve(null));
    client.on("close", () => resolve(null));
  });
  return cert;
}
