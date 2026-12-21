const plans = {
  "install-release": [
    "Panel update",
    "release dependencies image bundle prepare snapshot preview gateway switch https vpn manager",
  ],
  certificate: ["Reload certificate", "domains tls"],
  access: ["Panel access", "domains restart tls"],
  domains: ["Domain change", "domains restart tls"],
  restore: ["Restore backup", "validate pause import apply resume"],
  backup: ["Create backup", "export compress"],
  config: ["Gateway settings", "validate apply"],
  ports: ["Inbound changes", "validate ports apply"],
  diagnose: ["Connection test", "probe latency"],
  speed: ["Speed test", "probe latency download upload"],
};
const stages = {
  release: "Verify the release on GitHub",
  dependencies: "Check server dependencies",
  image: "Get the application image",
  bundle: "Extract and verify the bundle",
  prepare: "Prepare the deployment",
  snapshot: "Back up and verify the database",
  preview: "Test the panel and database in isolation",
  gateway: "Test the VPN gateway",
  switch: "Switch the panel to the new version",
  https: "Check the HTTPS proxy",
  vpn: "Start and check OpenVPN",
  manager: "Register the server tools",
  domains: "Validate domain settings",
  restart: "Restart the panel and gateway proxy",
  tls: "Verify panel access and TLS settings",
  ports: "Check and bind inbound ports",
  apply: "Save gateway settings",
  pause: "Disconnect clients and pause VPN access",
  validate: "Validate settings and routing",
  import: "Restore users, usage and subscriptions",
  resume: "Reopen VPN access and check listeners",
  export: "Read accounts and settings",
  compress: "Compress the archive",
  probe: "Check the outbound and exit IP",
  latency: "Measure response time",
  download: "Measure download speed",
  upload: "Measure upload speed",
  rollback: "Roll back changes",
  unconfirmed: "VPN readiness unconfirmed",
  reverted: "Previous state restored",
  recovery: "Rollback needs attention",
};
function installationFailure(job) {
  const last = job.events?.at(-1)?.stage;
  const outcome =
    last === "reverted"
      ? " Previous version restored."
      : ["rollback", "recovery"].includes(last)
        ? " Rollback incomplete. Check the server journal."
        : "";
  const cause =
    job.failure ||
    (last && stages[last]
      ? "Failed at “" + stages[last] + "”. Check the server journal."
      : "Check the server journal for details.");
  return "Update failed. " + cause + outcome;
}
function installationRejection(status) {
  return (
    {
      409: "The selected release is already installed or no longer in the release list. Refresh the list.",
      423: "An update is already in progress. Wait for it to finish.",
      502: "The host updater did not accept the request. Check for another management operation and review the service journal.",
      503: "The host updater socket is unavailable. Check vanessa-update.socket.",
      403: "The panel address could not be verified. Open the configured panel URL.",
    }[status] || "Could not start the update (HTTP " + status + ")."
  );
}
function timeline(kind, job) {
  const events = job.events || [],
    last = events.at(-1)?.stage;
  const rows = events.map(({ stage, time }, i) => {
    const label = stages[stage] || "Processing";
    const next = events[i + 1]?.stage;
    const status =
      next === "rollback" || stage === "recovery"
        ? "failed"
        : next || stage === "reverted"
          ? "success"
          : job.state;
    const symbol = status === "running" ? '<i class="spin"></i>' : status === "success" ? "✓" : "!";
    return `<li class="${status}"><b>${symbol}</b><span>${label}</span><time>${new Date(time * 1000).toLocaleTimeString("en-GB")}</time></li>`;
  });
  const plan = plans[kind][1].split(" ");
  if (job.state === "running" && (!last || plan.includes(last))) {
    for (const step of plan.slice(plan.indexOf(last) + 1))
      rows.push(`<li class="pending"><b>○</b>${stages[step]}</li>`);
  }
  return rows.join("");
}
function progressCard(kind, target) {
  const card = document.createElement("section");
  card.className = "activity";
  card.innerHTML = `<header><div><h2>${plans[kind][0]}</h2><p role="status"></p></div><button type="button" class="flat" aria-label="Minimize">−</button></header><ol></ol>`;
  if (target) {
    const link = document.createElement("a");
    link.href = target;
    link.textContent = "Open new panel address";
    card.append(link);
  }
  $("operations").prepend(card);
  const button = card.querySelector("button");
  let finished = false;
  button.onclick = () => {
    if (finished) return card.remove();
    const mini = card.classList.toggle("mini");
    button.textContent = mini ? "+" : "−";
    button.setAttribute("aria-label", mini ? "Expand" : "Minimize");
  };
  return (job, note) => {
    const last = job.events?.at(-1)?.stage;
    finished = job.state !== "running";
    card.dataset.state = job.state;
    if (finished) {
      button.innerHTML = icon("close");
      button.setAttribute("aria-label", "Dismiss");
      card.classList.remove("mini");
    }
    const message =
      note ||
      (job.state === "running"
        ? stages[last] || "Waiting for the server…"
        : job.state === "success"
          ? target || kind === "install-release"
            ? "Completed. Sign in again."
            : "Completed"
          : kind === "install-release"
            ? installationFailure(job)
            : last === "reverted"
              ? "Failed. Rollback completed."
              : last === "recovery"
                ? "Rollback failed. Check the server journal."
                : "Failed" + (last ? " · " + stages[last] : ""));
    const status = card.querySelector("p");
    if (status.textContent !== message) status.textContent = message;
    const list = card.querySelector("ol"),
      html = timeline(kind, job);
    if (list.innerHTML !== html) {
      list.innerHTML = html;
      const active =
        list.querySelector(".running") || list.querySelector(".failed") || list.lastElementChild;
      if (
        (last || finished) &&
        active &&
        active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight
      )
        list.scrollTop = active.offsetTop - list.clientHeight / 2;
    }
    if (
      finished &&
      job.state === "success" &&
      !note &&
      !["install-release", "domains", "access", "restore"].includes(kind)
    )
      setTimeout(() => card.remove(), 8000);
  };
}
async function operationFetch(path, options, kind, target) {
  if (!kind) return fetch(path, options);
  const draw = progressCard(kind, target);
  let id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join(""),
    job = { state: "running", events: [] },
    timer;
  const read = async () => {
    const r = await fetch(id.length === 48 ? "/host-activity" : "operation", {
      headers: { "X-Operation": id },
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) throw Error();
    return r.json();
  };
  const started = Date.now();
  let stopped = false;
  async function poll() {
    const current = id;
    try {
      const data = await read();
      if (stopped || current !== id) return;
      job = data;
      draw(job);
      if (job.state !== "running") return;
    } catch {
      if (stopped || current !== id) return;
      draw(
        job,
        id.length === 48 ? "Waiting for the panel to reconnect…" : "Waiting for a status update…",
      );
    }
    if (Date.now() - started > 3600000)
      return draw({ ...job, state: "failed" }, "Status unavailable. Sign in and check the result.");
    timer = setTimeout(poll, id.length === 48 ? 1500 : 700);
  }
  draw(job);
  try {
    const host = ["install-release", "domains", "access", "certificate"].includes(kind);
    if (!host) timer = setTimeout(poll, 400);
    const response = await fetch(path, {
      ...options,
      headers: { ...options.headers, "X-Operation": id },
    });
    clearTimeout(timer);
    if (host && response.ok) {
      id = (await response.clone().json()).id;
      if (id) poll();
      else draw({ state: "success" }, "Request accepted. Sign in again to check the result.");
    } else {
      stopped = true;
      if (!host) job = await read().catch(() => job);
      const warning = kind === "restore" && response.ok && !(await response.clone().json()).ready;
      draw(
        { ...job, state: response.ok ? "success" : "failed" },
        kind === "install-release" && !response.ok
          ? installationRejection(response.status)
          : warning
            ? "Data restored. VPN readiness is unconfirmed."
            : null,
      );
    }
    return response;
  } catch (e) {
    stopped = true;
    clearTimeout(timer);
    draw({ ...job, state: "failed" }, "Connection lost. Check the result before retrying.");
    throw e;
  }
}
