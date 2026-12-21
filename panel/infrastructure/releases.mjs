import fs from "node:fs";
import { read, control, now } from "./gateway.mjs";
const cache = { checking: false, versions: [], checked: 0 };
const order = (a, b) => a.localeCompare(b, "en", { numeric: true });
export function updateJob() {
  let job = {};
  try {
    job = JSON.parse(read(control + "status"));
  } catch {}
  if (job.state === "running" && now() - job.time > 3600) {
    job.state = "failed";
    job.failure =
      "The host sent no update progress for an hour. Check the service journal before retrying.";
  }
  return job;
}

export function info(force = false) {
  if (!cache.checking && now() - cache.checked > (force || cache.offline ? 60 : 600)) {
    cache.checking = true;
    fetch("https://api.github.com/repos/DanialSaebi/VanessaVPNPanel/releases?per_page=100", {
      signal: AbortSignal.timeout(6000),
      headers: { "user-agent": "VanessaVPNPanel" },
    })
      .then((r) => r.json())
      .then((list) => {
        const versions = list
          .filter((r) => !r.draft && !r.prerelease && /^v\d+\.\d+\.\d+$/.test(r.tag_name))
          .map((r) => r.tag_name.slice(1))
          .filter((v) => order(v, "2.0.0") >= 0)
          .sort((a, b) => order(b, a));
        Object.assign(cache, { versions, latest: versions[0], offline: false });
      })
      .catch(() => (cache.offline = true))
      .finally(() => Object.assign(cache, { checking: false, checked: now() }));
  }
  const current = read("/VERSION").trim();
  const job = updateJob();
  return {
    ...cache,
    current,
    available: !!cache.latest && order(cache.latest, current) > 0,
    enabled: !!fs.statSync(control + "request.sock", { throwIfNoEntry: false })?.isSocket(),
    job,
  };
}
