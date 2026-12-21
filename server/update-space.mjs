import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const MiB = 1024 ** 2;

// The preview database is a Docker volume. The host preview directory holds
// a second copy of the account snapshot and the generated gateway files.
export function planSpace(disks, { database, settings, bundle, saved, measured, migration }) {
  const snapshot = measured ? database : Math.ceil(database * 1.25) + MiB;
  const preview = snapshot + 3 * settings + 8 * MiB;
  // Allow for a fresh PostgreSQL catalog, WAL, indexes and the imported rows.
  const cluster = 96 * MiB + 3 * snapshot;
  const needs = {
    install: bundle + 4 * MiB + (migration ? cluster : 0),
    backup: measured ? 0 : saved + snapshot + 2 * MiB,
    docker: cluster,
  };
  const groups = new Map();
  function volume({ dev, free }) {
    if (!groups.has(dev)) groups.set(dev, { roles: [], free, needed: 0 });
    const group = groups.get(dev);
    group.free = Math.min(group.free, free);
    return group;
  }
  for (const [role, size] of Object.entries(needs)) {
    if (!size) continue;
    const group = volume(disks[role]);
    group.roles.push(role);
    group.needed += size;
  }
  // Only relocate the preview when it fits alongside the backup and any
  // Docker allocations on that device. Never charge a rejected location.
  const install = volume(disks.install);
  const backup = volume(disks.backup);
  const fits = (group) => group.free >= group.needed + preview;
  const stage = !fits(install) && fits(backup) ? "backup" : "install";
  const selected = stage === "backup" ? backup : install;
  selected.roles.push("preview");
  selected.needed += preview;

  const short = [...groups.values()].find((g) => g.free < g.needed);
  if (!short) return { stage };
  return {
    error: [
      "space",
      short.roles.join(","),
      Math.ceil(short.needed / MiB),
      Math.floor(short.free / MiB),
    ].join(":"),
  };
}

function disk(dir) {
  const { dev } = fs.statSync(dir);
  const { bavail, bsize } = fs.statfsSync
    ? fs.statfsSync(dir)
    : (() => {
        const [bavail, bsize] = execFileSync("stat", ["-f", "-c", "%a %S", dir], {
          encoding: "utf8",
        })
          .trim()
          .split(/\s+/)
          .map(Number);
        return { bavail, bsize };
      })();
  if (!Number.isFinite(bavail * bsize) || bsize <= 0) throw Error("Cannot read available space");
  return { dev, free: bavail * bsize };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [docker, estimate, snapshot, ...files] = process.argv.slice(2);
  const src = path.dirname(process.argv[1]);
  const size = (f) => fs.statSync(f, { throwIfNoEntry: false })?.size || 0;
  const migration = !fs.existsSync("data/postgres.ready");
  const measured = snapshot !== "-";
  const database = measured
    ? fs.statSync(snapshot).size
    : migration
      ? fs.statSync("data/users.db").size
      : Number(estimate);
  if (!Number.isSafeInteger(database) || database < 0 || !estimate.trim())
    throw Error("Invalid database size");
  const plan = planSpace(
    { install: disk("."), backup: disk(process.env.HOME), docker: disk(docker) },
    {
      database,
      migration,
      measured,
      settings: size("data/settings"),
      bundle: files.reduce((total, file) => total + size(path.join(src, file)), 0),
      saved: [
        ...files,
        ".env",
        "data/settings",
        "data/admin",
        "data/salt",
        "data/subscription.key",
        "data/revision",
        "data/panel_path",
        "data/setup",
      ].reduce((total, f) => total + size(f), 0),
    },
  );
  if (plan.error) {
    const [, roles, need, free] = plan.error.split(":");
    console.error(
      "Insufficient space for " + roles + ". Need " + need + " MiB, available " + free + " MiB.",
    );
    if (process.env.VANESSA_PROGRESS === "1") fs.writeSync(3, plan.error + "\n");
    process.exitCode = 1;
  } else console.log(plan.stage);
}
