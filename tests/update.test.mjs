import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { planSpace } from "../server/update-space.mjs";
import { diskFailure, updateDiagnostic } from "../server/update-errors.mjs";

const MiB = 1024 ** 2;
const disk = (dev, mb) => ({ dev, free: mb * MiB });
const data = {
  database: 10 * MiB,
  settings: MiB,
  bundle: MiB,
  saved: MiB,
  measured: false,
  migration: false,
};
const root = disk("root", 15 * 1024);
const common = { install: root, backup: root, docker: root };

test("A 472 MiB tmpfs does not block a host with 15 GiB available", () => {
  assert.equal(planSpace({ ...common, tmp: disk("tmpfs", 472) }, data).stage, "install");
  assert.doesNotMatch(fs.readFileSync("server/update.sh", "utf8"), /524288|\/tmp\b/);
});
test("Shared devices must fit every concurrent allocation", () => {
  const small = disk("one", 150);
  const plan = planSpace({ install: small, backup: small, docker: small }, data);
  assert.match(plan.error, /^space:install,backup,docker,preview:\d+:150$/);
  assert.equal(
    planSpace({ install: small, backup: small, docker: disk("volume", 150) }, data).stage,
    "install",
  );
});
test("Move the preview to the backup volume when the install volume is tight", () => {
  assert.equal(planSpace({ ...common, install: disk("other", 6) }, data).stage, "backup");
});
test("Only move preview files if the backup volume can fit all concurrent writes", () => {
  const disks = { install: disk("app", 6), backup: disk("backup", 40), docker: root };
  assert.equal(planSpace(disks, data).error, "space:install,preview:30:6");
  assert.equal(planSpace({ ...disks, backup: disk("backup", 41) }, data).stage, "backup");
  const shared = disk("backup", 170);
  assert.equal(
    planSpace({ ...disks, backup: shared, docker: shared }, data).error,
    "space:install,preview:30:6",
  );
});
test("Container storage and SQLite migration are counted separately", () => {
  const disks = { ...common, install: disk("other", 64) };
  assert.equal(planSpace(disks, data).stage, "install");
  assert.match(planSpace(disks, { ...data, migration: true }).error, /^space:install:/);
  assert.match(planSpace({ ...common, docker: disk("docker", 24) }, data).error, /^space:docker:/);
});
test("Second pass uses snapshot bytes and excludes the saved backup", () => {
  const disks = { ...common, backup: disk("backup", 1) };
  assert.equal(planSpace(disks, data).error, "space:backup:17:1");
  assert.equal(planSpace(disks, { ...data, measured: true }).stage, "install");
  assert.match(
    planSpace(common, { ...data, measured: true, database: 5000 * MiB }).error,
    /^space:/,
  );
});
test("Disk failures contain safe roles and both sizes", () => {
  const d = updateDiagnostic();
  d.marker("check:storage");
  d.marker("space:install,docker:345:120");
  assert.match(d.failure(1), /installation \+ Docker.*345 MiB.*120 MiB/);
  assert.equal(diskFailure("space:secret:23:4"), undefined);
  assert.equal(diskFailure("space:install:abc:4"), undefined);
  assert.equal(diskFailure("space:install:13:4\nsecret"), undefined);
});
test("Preserve the original failure through rollback without forwarding secrets", () => {
  const d = updateDiagnostic();
  d.marker("check:panel");
  d.stderr("port is already allocated user=secret");
  d.marker("rollback");
  d.marker("check:menu");
  d.stderr("no space left on device");
  d.marker("reverted");
  assert.match(d.failure(1), /panel.*port.*exit 1/);
  assert.doesNotMatch(d.failure(1), /secret|space left|vanessa/);
});
test("Every update check has a safe diagnostic and unknown codes cannot leak", () => {
  for (const file of ["menu.sh", "server/update.sh"]) {
    for (const [, name] of fs.readFileSync(file, "utf8").matchAll(/progress check:(\w+)/g)) {
      const d = updateDiagnostic();
      d.marker("check:" + name);
      assert.notEqual(d.failure(1), updateDiagnostic().failure(1), name);
    }
  }
  const d = updateDiagnostic();
  d.marker("check:settings");
  d.marker("check:secret");
  d.stderr("secret");
  assert.match(d.failure(1), /settings changed/);
  assert.doesNotMatch(d.failure(1), /secret/);
});
test("Both status views explain the cause, recovery outcome and legacy failures", () => {
  const context = {};
  vm.runInNewContext(fs.readFileSync("panel/web/operations.js", "utf8"), context);
  assert.match(
    context.installationFailure({ failure: "Out of space.", events: [{ stage: "reverted" }] }),
    /Out of space.*restored/,
  );
  assert.match(
    context.installationFailure({ events: [{ stage: "prepare" }] }),
    /Prepare the deployment/,
  );
  assert.match(context.installationRejection(423), /already in progress/);
});
