function chart(items) {
  const max = Math.max(1, ...items.flatMap((t) => [t.down, t.up]));
  const latest = items.at(-1);
  const paths = ["down", "up"]
    .map((k, i) => {
      const pts = items
        .map((v, j) =>
          [
            Math.round(8 + (j * 584) / Math.max(1, items.length - 1)),
            Math.round(142 - (132 * v[k]) / max),
          ].join(","),
        )
        .join(" ");
      return `<polyline points="${pts}" fill="none" stroke="${i ? "#749dff" : "var(--mint)"}" vector-effect="non-scaling-stroke" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.3"/>`;
    })
    .join("");
  return `<article class="card systemCard"><div class="row between"><h2>VPN throughput</h2><small>Last 180 samples</small></div><div class="row rates"><span>↓ ${bytes(latest?.down || 0)}/s</span><span>↑ ${bytes(latest?.up || 0)}/s</span></div>${items.length < 2 ? '<p class="placeholder">Collecting samples…</p>' : `<svg role="img" aria-label="Download and upload rates" class="plot" viewBox="0 0 600 148" preserveAspectRatio="none"><path d="M0 10H600M0 54H600M0 98H600M0 142H600" fill="none" stroke="var(--line)" stroke-dasharray="4 4"/>${paths}</svg>`}<div class="row between"><small>${items.length ? clockLabel(items[0].time) : "—"}</small><small>Peak ${bytes(max === 1 ? 0 : max)}/s</small><small>Now</small></div></article>`;
}
function clockLabel(ts) {
  return new Date(ts * 1000).toLocaleTimeString("en-GB", { timeZone: tehran });
}
function logPanel(list) {
  return `<section class="card systemCard"><div class="row between"><h2>Admin activity</h2><small>Tehran time</small></div>${list.map((v) => `<div class="logItem"><time>${new Date(v.time * 1000).toLocaleDateString("en-GB", { timeZone: tehran })} · ${clockLabel(v.time)}</time><span>${esc(v.user)} / ${esc(v.action)}${v.count ? " ×" + Number(v.count) : ""}</span><small class="${v.result === "success" ? "good" : "bad"}">${esc(v.result)}</small></div>`).join("") || "<p>No recent activity</p>"}</section>`;
}
const systemContent = new WeakMap();
function paintSystem() {
  if (!state || !current) return;
  if (current === "ssl" && $("certInfo")) {
    $("certInfo").innerHTML = sslStatus();
    return;
  }
  if (!["overview", "monitoring", "activity"].includes(current)) return;
  const root = current === "overview" ? $("systemSummary") : $("editor");
  if (current === "activity") {
    if (state.logs && (systemContent.get(root) !== state.logs || !root.children.length)) {
      root.innerHTML = logPanel(state.logs);
      systemContent.set(root, state.logs);
    }
    return;
  }
  const m = state.metrics;
  if (!m) return;
  const services = [
    ["OpenVPN", state.up],
    ["VPN worker", m.gateway],
    ["Database", true],
    ["Panel", true],
  ];
  const health = `<article class="card systemCard"><div class="row between"><h2>Host resources</h2><small>Up ${Math.floor(m.uptime / 86400)}d ${Math.floor(m.uptime / 3600) % 24}h</small></div>${["cpu", "ram", "disk"].map((k) => `<div class="resource"><b>${k.toUpperCase()}</b><progress max="100" value="${m[k] || 0}"></progress><span>${m[k] ?? "—"}%</span></div>`).join("")}<div class="row signals">${services.map(([name, ok]) => `<span class="${ok ? "good" : "bad"}">● ${name}</span>`).join("")}</div></article>`;
  const counts = state.counts || {};
  const html = `<div class="fleet"><span>v${esc(state.release.current)}</span><b>${Math.max(0, state.total - ["Expired", "Quota reached", "Suspended"].reduce((n, k) => n + (counts[k] || 0), 0))} active plans</b><span>${counts.Expired || 0} expired</span><span>${counts.Suspended || 0} suspended</span><span>${counts["Quota reached"] || 0} at quota</span><a href="ssl">${certSummary()}</a></div><div class="systems">${chart(state.history || [])}${health}</div>${current === "overview" ? logPanel(state.logs || []) : ""}`;
  if (systemContent.get(root) !== html || !root.children.length) {
    root.innerHTML = html;
    systemContent.set(root, html);
  }
}
function commandPalette() {
  if (!state || state.setup || document.querySelector("dialog[open]")) return;
  openDialog(
    "Jump to page",
    '<input type="search" placeholder="Find a page…" id="jump"><div id="results"></div>',
  );
  const input = $("jump");
  function search() {
    $("results").innerHTML = Object.entries(pages)
      .filter(([, p]) => p.slice(0, 2).join(" ").toLowerCase().includes(input.value.toLowerCase()))
      .map(
        ([id, [group, title, shape]]) =>
          `<button type="button" class="flat" data-page="${slug(id)}">${icon(shape)}${title}<small>${group}</small></button>`,
      )
      .join("");
  }
  input.oninput = search;
  search();
  input.focus();
  $("results").onclick = (e) => {
    const b = e.target.closest("[data-page]");
    if (b) {
      closeDialog();
      visit(b.dataset.page);
    }
  };
  $("form").onsubmit = (e) => {
    e.preventDefault();
    $("results").querySelector("button")?.click();
  };
}
document.addEventListener("DOMContentLoaded", () => {
  const media = matchMedia("(prefers-color-scheme: light)");
  const theme = $("theme");
  theme.value = localStorage.getItem("appearance") || "system";
  const apply = () =>
    document.documentElement.classList.toggle(
      "light",
      theme.value === "light" || (theme.value === "system" && media.matches),
    );
  theme.onchange = () => {
    localStorage.setItem("appearance", theme.value);
    apply();
  };
  media.onchange = apply;
  apply();
  document.body.classList.toggle("compact", localStorage.getItem("compact") === "1");
  $("compact").onclick = () =>
    localStorage.setItem("compact", document.body.classList.toggle("compact") ? "1" : "0");
  for (const a of $("pages").querySelectorAll("a")) {
    a.title = a.textContent;
    a.setAttribute("aria-label", a.title);
  }
  $("commands").onclick = commandPalette;
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
      e.preventDefault();
      commandPalette();
    }
  });
});
