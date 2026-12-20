import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import net from "node:net";
import { EventEmitter, once } from "node:events";
import { withPausedVPN } from "../panel/infrastructure/maintenance.mjs";
import { track, activity } from "../panel/infrastructure/operations.mjs";
import { restore } from "../panel/application/accounts.mjs";

function socketPath(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vpn-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "restore.sock");
}

test("Restore requires confirmation before parsing or interrupting a connection", async () => {
  await assert.rejects(restore({ archive: "bad" }), { status: 409 });
});

test("An unavailable gateway stops the restore before database writes", async (t) => {
  const file = socketPath(t);
  let called = false;
  await assert.rejects(
    withPausedVPN(
      () => {
        called = true;
      },
      file,
      50,
    ),
    { status: 503 },
  );
  assert.equal(called, false);
  assert(!fs.existsSync(file));
});

for (const failure of [false, true]) {
  test(
    "Gateway pause waits for acknowledgement and releases on " + (failure ? "rollback" : "commit"),
    async (t) => {
      const file = socketPath(t);
      let called = false;
      const task = withPausedVPN(() => {
        called = true;
        if (failure) throw Error("rollback");
      }, file);
      const client = net.connect(file);
      const closed = once(client, "close");
      await once(client, "connect");
      assert.equal(called, false);
      client.write("paused\n");
      if (failure) await assert.rejects(task, /rollback/);
      else await task;
      await closed;
      assert.equal(called, true);
      assert(!fs.existsSync(file));
    },
  );
}
test("Activity is scoped to the requesting session and records failure", () => {
  const res = new EventEmitter();
  const id = "a".repeat(32);
  const step = track(id, "one", res);
  step("validate");
  step("pause");
  assert.equal(activity(id, "one").state, "running");
  assert.equal(activity(id, "two"), null);
  assert.equal(activity(id), null);
  assert.equal(activity("../settings", "one"), null);
  res.statusCode = 503;
  res.emit("finish");
  assert.equal(activity(id, "one").state, "failed");
  assert.deepEqual(
    activity(id, "one").events.map((e) => e.stage),
    ["validate", "pause"],
  );
});
