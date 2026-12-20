const $ = (id) => document.getElementById(id);
$("mesh").innerHTML = Array.from(
  { length: 38 },
  (_, i) =>
    `<path d="M-20 ${200 + i * 2} C230 ${180 - i * 5} 290 ${400 - i * 2} 520 ${95 + i * 2} S740 ${110 + i * 3} 820 15"/>`,
).join("");
const base = location.pathname;
$("qrCode").src = $("bigQR").src = base + "/qr";
$("expandQR").onclick = () => $("scan").showModal();
$("done").onclick = () => $("scan").close();
const size = (n) =>
  n === 0
    ? "0 B"
    : n < 1048576
      ? (n / 1024).toFixed(1) + " KiB"
      : n < 1073741824
        ? (n / 1048576).toFixed(1) + " MiB"
        : +(n / 1073741824).toFixed(2) + " GiB";
const date = (n) =>
  new Date(n * 1000).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tehran",
  });
let hideTimer,
  refreshTimer,
  loading = false;
function conceal() {
  clearTimeout(hideTimer);
  $("password").value = "";

  $("reveal").textContent = "Show";
}
async function copy(btn, password) {
  btn.disabled = true;
  try {
    let value = $("username").value;
    if (password) {
      const res = await fetch(base + "/password", { cache: "no-store" });
      if (!res.ok) throw Error();
      value = (await res.json()).password;
    }
    if (document.hidden || $("access").hidden || $("account").hidden) return;
    await navigator.clipboard.writeText(value);
    btn.textContent = "Copied";
  } catch {
    btn.textContent = "Retry";
  } finally {
    btn.disabled = false;
    setTimeout(() => (btn.textContent = "Copy"), 1800);
  }
}
$("copyUser").onclick = (e) => copy(e.currentTarget, false);
$("copyPassword").onclick = (e) => copy(e.currentTarget, true);
$("reveal").onclick = async () => {
  if ($("password").value) return conceal();
  const btn = $("reveal");
  btn.disabled = true;
  try {
    const res = await fetch(base + "/password", { cache: "no-store" });
    if (!res.ok) throw Error();
    const data = await res.json();
    if (document.hidden || $("access").hidden || $("account").hidden) return;

    $("password").value = data.password;
    btn.textContent = "Hide";
    hideTimer = setTimeout(conceal, 20000);
  } catch {
    conceal();
    refresh();
  } finally {
    btn.disabled = false;
  }
};
$("port").onchange = () => {
  $("download").href = base + "/profile/" + $("port").value;
};
async function refresh() {
  if (document.hidden || loading) return;
  loading = true;
  clearTimeout(refreshTimer);
  try {
    const res = await fetch(base + "/status", {
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (refreshVersion(res)) return;
    if (!res.ok) throw Error();
    const d = await res.json();
    $("account").hidden = false;
    $("message").textContent = "";
    $("live").textContent = "Live";
    $("live").classList.remove("off");
    $("username").value = $("name").textContent = d.username;
    $("status").textContent = d.status;
    const pct = d.limit ? Math.min(100, Math.round((100 * d.used) / d.limit)) : 0;
    $("ring").style.setProperty("--pct", pct + "%");
    $("rate").textContent = d.limit ? pct + "%" : "∞";
    $("caption").textContent = d.limit ? "Data used" : "No data cap";
    $("used").textContent = size(d.used);
    $("limit").textContent = d.limit ? size(d.limit) : "Unlimited";
    $("left").textContent = d.limit ? size(Math.max(0, d.limit - d.used)) : "Unlimited";
    const left = Math.max(0, d.expiry - d.now);
    const duration = d.days ? d.days * 86400 : d.started ? d.expiry - d.started : 0;
    const percent = d.expiry && duration > 0 ? Math.min(100, (100 * left) / duration) : 0;
    $("clock").style.setProperty("--pct", percent + "%");
    $("timeRate").textContent = !d.expiry
      ? d.days
        ? "—"
        : "∞"
      : !left
        ? "0%"
        : duration <= 0
          ? "—"
          : percent < 1
            ? "<1%"
            : Math.round(percent) + "%";
    $("timeLabel").textContent = d.expiry ? "Time left" : d.days ? "Not started" : "No expiry";
    $("remaining").textContent = !d.expiry
      ? d.days
        ? "Not started"
        : "Unlimited"
      : !left
        ? "Expired"
        : left < 60
          ? "<1 min"
          : Math.floor(left / 86400) +
            "d " +
            Math.floor((left / 3600) % 24) +
            "h " +
            Math.floor((left / 60) % 60) +
            "m";
    $("expiry").textContent = d.expiry
      ? date(d.expiry)
      : d.days
        ? d.days + " days from first connection"
        : "Unlimited";
    $("last").textContent = d.last ? date(d.last) : "No connections yet";
    const ports = Object.entries(d.ports);
    $("access").hidden = !ports.length;
    if (!ports.length) conceal();
    const select = $("port");
    if (select.dataset.list !== JSON.stringify([ports, d.publicPorts])) {
      const prev = select.value;
      select.replaceChildren(
        ...ports.map(([port, name]) => new Option(name + " · TCP " + d.publicPorts[port], port)),
      );
      if (d.ports[prev]) select.value = prev;
      select.dataset.list = JSON.stringify([ports, d.publicPorts]);
      select.onchange();
    }
    $("download").download = $("file").textContent = d.filename + ".ovpn";
  } catch {
    $("scan").close();
    $("account").hidden = true;
    conceal();
    $("live").classList.add("off");
    $("live").textContent = "Offline";
    $("message").textContent =
      "This link is unavailable. Check your connection or request a new link.";
  } finally {
    loading = false;
    refreshTimer = setTimeout(refresh, 5000);
  }
}
document.addEventListener("visibilitychange", () => (document.hidden ? conceal() : refresh()));
window.addEventListener("pagehide", conceal);
refresh();
