import fs from "node:fs";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { live } from "./gateway.mjs";

// Keep the listener open throughout the transaction, including on gateway restart.
export async function withPausedVPN(action, path = "restore.sock", timeout = 12000) {
  const clients = new Set();
  const server = net.createServer();
  try {
    await new Promise((resolve, reject) => {
      server.on("error", reject);
      server.on("connection", (peer) => {
        clients.add(peer);
        peer.on("error", () => peer.destroy());
        peer.on("close", () => clients.delete(peer));
        let reply = "";
        peer.on("data", (chunk) => {
          reply += chunk;
          if (reply === "paused\n") resolve();
          else if (reply.length >= 7) peer.destroy();
        });
      });
      // Only remove an abandoned socket from a previous panel process.
      if (fs.lstatSync(path, { throwIfNoEntry: false })?.isSocket()) fs.unlinkSync(path);
      server.listen(path);
      const timer = setTimeout(
        () => reject(Object.assign(Error("Gateway pause timed out"), { status: 503 })),
        timeout,
      );
      server.once("close", () => clearTimeout(timer));
    });
    if (
      fs.existsSync("deployment.lock") &&
      Date.now() - fs.statSync("deployment.lock").mtimeMs < 3600000
    )
      throw Object.assign(Error("Update in progress"), { status: 423 });
    return await action();
  } finally {
    server.close();
    for (const peer of clients) peer.destroy();
  }
}

export async function waitForVPN(config) {
  for (let i = 0; i < 60; i++) {
    if (!fs.existsSync("reload") && live(config).healthy) return true;
    await delay(250);
  }
  return false;
}
