import net from "node:net";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { outbound, check } from "../domain/routing.mjs";
import { command } from "./gateway.mjs";
let busy = false;
const last = new Map();
export async function diagnose(link, speed, step = () => {}) {
  check(!busy && Date.now() - (last.get(speed) || 0) > (speed ? 30000 : 3000), 429);
  busy = true;
  last.set(speed, Date.now());
  let proc;
  try {
    step("probe");
    const srv = net.createServer().listen(0, "127.0.0.1");
    await once(srv, "listening");
    const port = srv.address().port;
    srv.close();
    const config = {
      log: { loglevel: "none" },
      inbounds: [{ listen: "127.0.0.1", port, protocol: "http", settings: {} }],
      outbounds: [outbound(link)],
    };
    proc = spawn("/xray", ["run", "-c", "stdin:"], { stdio: ["pipe", "ignore", "ignore"] });
    proc.stdin.on("error", () => {});
    proc.stdin.end(JSON.stringify(config));
    const call = (path, args = [], body) =>
      command(
        "curl",
        [
          "-fsS",
          "--max-time",
          "7",
          "--proxy",
          "http://127.0.0.1:" + port,
          ...args,
          "https://speed.cloudflare.com/" + path,
        ],
        body,
      );
    let trace;
    for (let i = 0; i < 30; i++) {
      await delay(60);
      check(proc.exitCode === null, 502);
      try {
        trace = await call("cdn-cgi/trace");
        break;
      } catch {
        if (i > 6) throw Error();
      }
    }
    const ip = trace.match(/^ip=(.*)$/m)?.[1];
    check(net.isIP(ip), 502);
    step("latency");
    const times = [];
    for (let i = 0; i < 3; i++)
      times.push(+(await call("__down?bytes=0", ["-o", "/dev/null", "-w", "%{time_total}"])));
    const result = {
      ip,
      country: trace.match(/^loc=([A-Z]{2})$/m)?.[1] || "",
      latency: Math.round(times.sort((a, b) => a - b)[1] * 10000) / 10,
    };
    if (speed) {
      const rate = ["-o", "/dev/null", "-w"];
      step("download");
      result.download = Number(
        (+(await call("__down?bytes=5000000", [...rate, "%{speed_download}"])) * 8e-6).toFixed(2),
      );
      step("upload");
      result.upload = Number(
        (
          +(await call(
            "__up",
            [...rate, "%{speed_upload}", "--data-binary", "@-"],
            Buffer.alloc(1000000),
          )) * 8e-6
        ).toFixed(2),
      );
    }
    return result;
  } finally {
    proc?.kill();
    busy = false;
  }
}
