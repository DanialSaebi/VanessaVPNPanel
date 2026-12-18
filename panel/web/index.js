const $ = (id) => document.getElementById(id);
function privateFields(root) {
  for (const field of root.querySelectorAll("input:not(#auth input),textarea")) {
    field.autocomplete = "off";
    field.setAttribute("data-1p-ignore", "");
    field.setAttribute("data-lpignore", "true");
    field.setAttribute("data-bwignore", "");
    if (field.type === "password" && CSS.supports("-webkit-text-security", "disc")) {
      field.setAttribute("data-masked", "");
      field.type = "text";
      field.spellcheck = false;
      field.autocapitalize = "off";
    }
  }
}
privateFields(document);
const shapes = {
  link: "M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2 M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2",
  dashboard: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  globe: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M3 12h18 M12 3q-8 9 0 18 8-9 0-18Z",
  panel: "M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM9 3v18",
  menu: "M3 6h18M3 12h18M3 18h18",
  chevron: "M9 6l6 6-6 6",
  up: "M12 20V4m-6 6 6-6 6 6",
  down: "M12 4v16m6-6-6 6-6-6",
  file: "M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6 M9 17h4",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M5 21a7 6 0 0 1 14 0",
  incoming: "M20 14v5q0 2-2 2H5q-2 0-2-2V6q0-2 2-2h5 M21 3 10 14m0-7v7h7",
  outgoing: "M20 14v5q0 2-2 2H5q-2 0-2-2V6q0-2 2-2h5 M10 14 21 3m-7 0h7v7",
  shield: "M12 2 4 5v6q0 7 8 11 8-4 8-11V5z M9 12l2 2 4-5",
  server: "M3 4h18v6H3z M3 14h18v6H3z M6 7h1M6 17h1",
  transfer: "M7 20V4L3 8m4-4 4 4M17 4v16l4-4m-4 4-4-4",

  lock: "M5 10h14v11H5z M8 10V7a4 4 0 018 0v3 M12 14v3",
  eye: "M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 11-6 0 3 3 0 016 0",
  back: "M20 12H4m7-7-7 7 7 7",
  arrow: "M4 12h16m-7-7 7 7-7 7",
  exit: "M10 4H4v16h6 M10 12h11m-5-5 5 5-5 5",
  settings:
    "M3 7h3m5 0h10M3 17h10m5 0h3 M11 7a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0 M18 17a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0",
  search: "M17 10a7 7 0 11-14 0 7 7 0 0114 0M15 15l6 6",
  download: "M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5",
  plus: "M5 12h14M12 5v14",
  close: "M6 6l12 12M6 18 18 6",
  activity: "M2 12h5l3-9 4 18 3-9h5",
  route: "M4 7h12a5 5 0 010 10H4m4-4-4 4 4 4M4 7l4-4M4 7l4 4",
  users: "M13 8a4 4 0 11-8 0 4 4 0 018 0M2 20a7 6 0 0114 0M16 5q6 3 0 6m2 4q4 1 4 5",
  more: "M5 12h.2M12 12h.2M19 12h.2",
  edit: "M4 16 17 3l4 4L8 20l-5 1Z M14 6l4 4",
  trash: "M3 6h18m-15 0 1 15h10l1-15M9 6V3h6v3m-5 4v7m4-7v7",
  reset: "M4 10a8 8 0 118 10 8 8 0 01-7-4M4 4v6h6",
};
function icon(name) {
  if (name === "logo")
    return '<svg width="35" height="35" viewBox="0 0 40 40"><path fill="#66f3ca" d="M1 4h11l10 19-5 11Z"/><path fill="#2fc69f" d="M18 37 29 4h10L23 37Z"/><path fill="#abffe7" d="M16 4h9l-4 11Z"/></svg>';
  return (
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === "more" ? 3.5 : 1.75) +
    '" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    shapes[name] +
    '"/></svg>'
  );
}
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
document
  .querySelectorAll(".brand")
  .forEach((el) => (el.innerHTML = icon("logo") + "<div>Vanessa<span>VPN</span></div>"));
function landscape(id) {
  const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
  const ref = (name) => "url(#" + id + name + ")";
  function ridge(x, t) {
    return (
      125 +
      105 * t +
      26 * Math.sin(x / 110 + t * 3) +
      15 * Math.cos(x / 53 - t * 5) -
      65 * Math.exp(-(((x - 345 - 92 * t) / 85) ** 2)) -
      66 * Math.exp(-(((x - 770 + 42 * t) / 80) ** 2))
    );
  }
  const lines = repeat(38, (i) => {
    const t = i / 37;
    const points = repeat(126, (j) => `${j * 7},${ridge(j * 7, t).toFixed(1)} `);
    return `<polyline points="${points}" opacity="${0.23 + 0.46 * (1 - t)}"/>`;
  });
  const cross = repeat(112, (i) => {
    const points = repeat(38, (j) => {
      const t = j / 37,
        x = i * 8 + (i - 56) * t * 1.6;
      return `${x.toFixed(1)},${ridge(x, t).toFixed(1)} `;
    });
    return `<polyline points="${points}" opacity=".28"/>`;
  });
  return `<svg viewBox="${id === "login" ? "424 0 320 240" : "0 0 840 240"}" width="100%" height="100%" preserveAspectRatio="${id === "login" ? "xMid" : "xMax"}YMid slice" aria-hidden="true">
   <defs>
    <linearGradient id="${id}sky" x2="0" y2="1"><stop stop-color="#0b1c2a"/><stop offset="1" stop-color="#0b3541"/></linearGradient>
    <radialGradient id="${id}halo"><stop stop-color="#22ffd0" stop-opacity=".42"/><stop offset="1" stop-color="#09ded0" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}wire"><stop stop-color="#3990f8"/><stop offset=".46" stop-color="#26d6d3"/><stop offset=".76" stop-color="#6fffd4"/><stop offset="1" stop-color="#28b7db"/></linearGradient>
    <linearGradient id="${id}glass" x1="0" y1="0" x2=".8" y2="1"><stop stop-color="#73ffdb"/><stop offset=".32" stop-color="#22b6a4"/><stop offset=".65" stop-color="#095764"/><stop offset="1" stop-color="#06bc9d"/></linearGradient>
    <linearGradient id="${id}edge" x2=".8" y2="1"><stop stop-color="#ddfffd"/><stop offset=".53" stop-color="#6bfbd0"/><stop offset="1" stop-color="#18e5d6"/></linearGradient>
    <path id="${id}shield" d="M0 -68Q27 -53 58 -48V-8Q56 39 0 70Q-56 39 -58 -8V-48Q-27 -53 0 -68Z"/>
   </defs>
   <path fill="${ref("sky")}" d="M0 0h840v240H0z"/>
   <ellipse cx="588" cy="117" rx="283" ry="206" fill="${ref("halo")}"/>
   ${repeat(99, (i) => `<circle cx="${(i * 137) % 839}" cy="${(i * i * 23) % 235}" r="${0.4 + (i % 4) * 0.25}" fill="#b9fff6" opacity="${0.15 + (i % 7) * 0.1}"/>`)}
   <g stroke="${ref("wire")}" stroke-width=".75" fill="none">${lines}${cross}</g>
   <g fill="none" stroke="#7cf9ee">
    <path d="M225 142Q418 -54 584 109Q720 -21 821 110" stroke-dasharray="3 6" opacity=".7"/>
    <ellipse cx="584" cy="198" rx="108" ry="16" opacity=".45"/>
    <ellipse cx="584" cy="198" rx="80" ry="11" opacity=".78"/>
   </g>
   <ellipse cx="584" cy="198" rx="97" ry="15" fill="${ref("halo")}"/>
   ${[
     [269, 102],
     [414, 45],
     [728, 45],
     [788, 75],
     [330, 170],
     [674, 159],
   ]
     .map(
       ([x, y]) =>
         `<g transform="translate(${x} ${y})"><circle r="15" fill="${ref("halo")}"/><circle class="beacon" r="6" stroke="#93ffe6" fill="none"/><circle r="2.75" fill="#edfff8"/></g>`,
     )
     .join("")}
   <g transform="translate(584 105)">
    <use href="#${id}shield" transform="translate(0 6)" fill="#035762" stroke="#10e6ca" stroke-width="2"/>
    <use href="#${id}shield" fill="${ref("glass")}" stroke="${ref("edge")}" stroke-width="3"/>
    <use href="#${id}shield" transform="scale(.88)" fill="#052f42" fill-opacity=".72" stroke="#7bffed" stroke-opacity=".7" stroke-width="1.5"/>
    <path d="M0 -59Q24 -46 51 -42V-8Q50 34 0 61Z" fill="#031e38" opacity=".27"/>
    <path d="M-31 -25h17L3 5l-9 17ZM-2 29l19-54h15L7 29ZM-8-25H9L1-8Z" fill="#b2ffec"/>
   </g></svg>`;
}
$("landscape").innerHTML = landscape("banner");
document
  .querySelector(".art")
  .insertAdjacentHTML("beforeend", '<div class="artwork">' + landscape("login") + "</div>");
let state,
  timer,
  busy = false;
function msg(t) {
  $("toast").textContent = t;
  $("toast").hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($("toast").hidden = true), 3200);
}
function reveal(btn) {
  $("pw").type = $("pw").type === "password" ? "text" : "password";
  btn.setAttribute("aria-label", $("pw").type === "text" ? "Hide password" : "Show password");
}
async function post(path, data = {}, btn) {
  const original = btn?.innerHTML;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML =
      '<i class="spin"></i>' +
      (path === "login" ? "Signing in…" : path === "logout" ? "Signing out…" : "Saving…");
  }
  try {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(data.op === "config" ? 110000 : 15000),
    });
    if (!res.ok) {
      if (res.status === 401 && path !== "login") {
        location.reload();
        throw Error("Session expired.");
      }
      if (path === "setup" || path === "setup-link") {
        const { field } = await res.json().catch(() => ({}));
        const error = new Error("Setup could not be saved.");
        error.field = field;
        throw error;
      }
      throw Error(
        res.status === 429
          ? "Too many attempts. Try again in five minutes."
          : res.status === 401
            ? "Incorrect username or password."
            : {
                add: "Check the account details or try another username.",
                path: "Use letters, numbers, underscores, hyphens and single slashes.",
                admin: "Check your current password and try again.",
                config: "Check the VLESS link and DNS addresses.",
              }[data.op] || "Unable to save. Check the details and try again.",
      );
    }
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = original;
    }
  }
}
$("auth").onsubmit = async (e) => {
  e.preventDefault();
  $("authError").hidden = true;
  try {
    await post("login", Object.fromEntries(new FormData(e.target)), e.submitter);
    e.target.reset();
    $("pw").type = "password";
    await refresh();
  } catch (err) {
    $("authError").textContent = err.message;
    $("authError").hidden = false;
  }
};
async function logout(btn) {
  try {
    if (dirty && !confirm("Discard your changes and sign out?")) return;
    await post("logout", {}, btn);
    dirty = false;
    location.reload();
  } catch {
    msg("Could not sign out. Please retry.");
  }
}
function bytes(n) {
  const i = n ? Math.min(4, Math.floor(Math.log(n) / Math.log(1024))) : 0;
  return +(n / 1024 ** i).toFixed(2) + " " + ["B", "KiB", "MiB", "GiB", "TiB"][i];
}
const tehran = "Asia/Tehran";
const calendar = new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn", {
  timeZone: tehran,
  year: "numeric",
  month: "numeric",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
const parts = (t) => Object.fromEntries(calendar.formatToParts(t).map((p) => [p.type, p.value]));
function date(n) {
  if (!n) return "—";
  const t = parts(n * 1000);
  return t.day + " " + months[t.month - 1] + " " + t.year + " · " + t.hour + ":" + t.minute;
}
function expiryLabel(r) {
  if (!r.duration_days) return r.expire_ts ? date(r.expire_ts) : "Unlimited";
  return r.activated_ts
    ? date(r.expire_ts) + "<small>Started " + date(r.activated_ts) + "</small>"
    : r.duration_days + " days<small>From first connection</small>";
}
const months =
  "Farvardin Ordibehesht Khordad Tir Mordad Shahrivar Mehr Aban Azar Dey Bahman Esfand".split(" ");
const dayMs = 86400000;
function nowruz(y) {
  for (let d = 18; d <= 23; d++) {
    const t = Date.UTC(y + 621, 2, d, 12),
      p = parts(t);
    if (+p.year === y && +p.month === 1 && +p.day === 1) return t;
  }
  throw Error("Invalid year");
}
function options(start, end, value, labels) {
  return Array.from(
    { length: end - start + 1 },
    (_, i) =>
      '<option value="' +
      (i + start) +
      '" ' +
      (i + start === +value ? "selected" : "") +
      ">" +
      (labels ? labels[i] : (i + start).toLocaleString("en-US", { useGrouping: false })) +
      "</option>",
  ).join("");
}
function updateDays() {
  const y = +$("jy").value,
    m = +$("jm").value;
  const max = m <= 6 ? 31 : m < 12 ? 30 : (nowruz(y + 1) - nowruz(y)) / dayMs - 336;
  $("jd").innerHTML = options(1, max, Math.min(max, +$("jd").value || 1));
}
function fixedExpiry() {
  const y = +$("jy").value,
    m = +$("jm").value,
    d = +$("jd").value;
  const offset = (m <= 7 ? (m - 1) * 31 : 186 + (m - 7) * 30) + d - 1;
  const clock = $("jt").value;
  return (
    new Date(nowruz(y) + offset * dayMs).toISOString().slice(0, 10) +
    "T" +
    clock +
    (clock.length === 5 ? ":00" : "")
  );
}
function toggleMode() {
  for (const id of ["days", "fixed"])
    $("box-" + id).hidden = $("box-" + id).disabled = $("mode").value !== id;
}

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const publicPort = (port) => state.publicPorts[port];
let step = 0;
function setupStep(n) {
  step = n;
  $("counter").textContent = n + 1 + " / 3";
  $("steps").value = n + 1;
  $("onboard")
    .querySelectorAll("fieldset")
    .forEach((el, i) => (el.hidden = i !== n));
  $("prevStep").hidden = n === 0;
  $("skipStep").hidden = n === 0;
  $("nextStep").textContent = n === 2 ? "Finish" : "Continue";
  $("setupError").textContent = "";
}
$("prevStep").onclick = () => setupStep(step - 1);
$("skipStep").onclick = () => {
  if (step === 1) {
    $("firstLink").value = "";
    setupStep(2);
    return;
  }
  $("firstDNS").value = "";
  $("firstFile").value = "";
  $("onboard").requestSubmit($("nextStep"));
};
$("onboard").onsubmit = async (e) => {
  e.preventDefault();
  const password = $("newAdmin").value,
    link = $("firstLink").value.trim();
  if (step === 0) {
    if (!$("newAdmin").reportValidity()) return;
    if (password !== $("repeatAdmin").value)
      return ($("setupError").textContent = "Passwords do not match.");
    return setupStep(1);
  }
  $("setupError").textContent = "";
  $("skipStep").disabled = $("prevStep").disabled = true;
  try {
    if (step === 1) {
      if (link) await post("setup-link", { link }, $("nextStep"));
      return setupStep(2);
    }
    await post(
      "setup",
      {
        password,
        link,
        dns: $("firstDNS").value,
        filename: $("firstFile").value.replace(/\.ovpn$/i, ""),
      },
      $("nextStep"),
    );
    location.replace(state.path + "overview");
  } catch (error) {
    const field = {
      password: [0, "newAdmin", "Use a password with 14–128 characters."],
      link: [
        1,
        "firstLink",
        "Check the VLESS address, ID and transport options, or skip this step.",
      ],
      dns: [2, "firstDNS", "Enter one to three IPv4 addresses separated by commas."],
      filename: [
        2,
        "firstFile",
        "Start with a letter, digit, underscore or hyphen. Use up to 63 characters, including spaces and dots.",
      ],
      xray: [
        1,
        "firstLink",
        "Xray could not validate the configuration. Check the link or skip this step.",
      ],
    }[error.field];
    if (field) {
      setupStep(field[0]);
      $(field[1]).focus();
    }
    $("setupError").textContent =
      field?.[2] || "Setup could not be saved. Check the connection and panel logs, then retry.";
  } finally {
    $("skipStep").disabled = $("prevStep").disabled = false;
  }
};
let pollTimer;
async function refresh() {
  if (busy || document.hidden) return;
  clearTimeout(pollTimer);
  busy = true;
  try {
    const res = await fetch("state", {
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401) {
      $("wizard").hidden = true;
      $("onboard").reset();
      $("modal").close();
      current = null;
      dirty = false;
      drawer(false);
      $("editor").replaceChildren();
      $("form").replaceChildren();
      $("login").hidden = false;
      $("main").hidden = true;
      $("boot").hidden = true;
      state = null;
      return;
    }
    if (!res.ok) throw Error();
    const prior = state;
    state = await res.json();
    $("adminName").textContent = state.adminName || "admin";
    $("wizard").hidden = !state.setup;
    if (state.setup) {
      $("login").hidden = $("main").hidden = $("boot").hidden = true;
      if (!prior?.setup) setupStep(0);
      return;
    }
    $("vpnPort").textContent = Object.values(state.publicPorts).join(", ");
    const link = $("pages").querySelector('a[href="updates"]');
    link.classList.toggle("available", !!state.release?.available);
    if (current === "updates" && JSON.stringify(prior?.release) !== JSON.stringify(state.release))
      updates();
    if (current && prior && !dirty && !$("modal").open) {
      if (
        ["inbounds", "outbounds", "groups", "rules", "dns", "profile"].includes(current) &&
        prior.revision !== state.revision
      )
        openPage();
      if (current === "subscriptions") {
        const select = $("subscriber");
        if (
          select &&
          !select.disabled &&
          JSON.stringify(prior.users.map((u) => [u.username, u.can_share])) !==
            JSON.stringify(state.users.map((u) => [u.username, u.can_share]))
        ) {
          const keep = select.value;
          select.replaceChildren(
            new Option("Select a user", ""),
            ...state.users.map((u) => new Option(u.username, u.username)),
          );
          select.value = keep;
          if (
            select.value !== keep ||
            prior.users.find((u) => u.username === keep)?.can_share !==
              state.users.find((u) => u.username === keep)?.can_share
          )
            select.onchange();
        }
      }
    }
    $("boot").hidden = true;
    $("login").hidden = true;
    $("main").hidden = false;
    $("domain").textContent = state.vpnDomain;
    $("warn").textContent = state.initial ? "Change your temporary password in Security." : "";
    const paused = state.target === "No outbound configured";
    $("status").className = "chip " + (state.up && !paused ? "good" : "bad");
    $("status").textContent = paused
      ? "Default route blocked"
      : state.up
        ? "Gateway online"
        : "Status unavailable";
    const updated = new Date(state.now * 1000).toLocaleTimeString("en-GB", { timeZone: tehran });
    $("liveLabel").textContent = "Live";
    $("sync").classList.remove("failed");
    $("sync").title = "Updated " + updated + " · Every 5s · Click to refresh";
    $("sync").setAttribute("aria-label", $("sync").title);
    $("updated").textContent = "Updated " + updated;
    $("active").textContent = state.up ? state.users.filter((r) => r.active).length : "—";
    $("total").textContent = state.users.length;
    $("usage").textContent = bytes(state.users.reduce((a, r) => a + r.vol_used, 0));
    $("target").textContent = state.target;
    dashboard();
    if (!current) openPage();
    render();
  } catch {
    $("status").className = "chip bad";
    $("status").textContent = "Connection lost";
    $("updated").textContent = "Connection lost";
    $("liveLabel").textContent = "Offline";
    $("sync").classList.add("failed");
    $("sync").title = "Connection lost · Click to retry";
    $("sync").setAttribute("aria-label", $("sync").title);
    $("bootText").textContent = "Gateway unavailable. Retrying…";
    if (!$("login").hidden) {
      $("authError").textContent = "Unable to load the dashboard. Reload to retry.";
      $("authError").hidden = false;
    }
  } finally {
    busy = false;
    if ($("login").hidden) pollTimer = setTimeout(refresh, 5000);
  }
}
function statusOf(r) {
  if (!r.ports) return "Suspended";
  if (r.expire_ts && r.expire_ts <= state.now) return "Expired";
  if (r.blocked) return "Quota reached";
  return state.up ? (r.active ? "Online" : "Offline") : "Unknown";
}
let previousRows = "";
function render() {
  const users = state.users.filter(
    (r) =>
      r.username.toLowerCase().includes($("search").value.trim().toLowerCase()) &&
      (!$("filter").value || $("filter").value === statusOf(r)),
  );
  $("empty").hidden = !!users.length;
  $("table").hidden = !users.length;
  $("emptyTitle").textContent = state.users.length ? "No matching users" : "No users yet";
  $("emptyText").textContent = state.users.length
    ? "Try a different search or status."
    : "Add a user to grant access to this gateway.";
  const html = users
    .map(
      (r) => `
 <tr><td><div class="row">${avatar(r.username)}<b>${esc(r.username)}</b></div></td>
 <td><span class="chip ${r.blocked ? "bad" : r.active ? "good" : ""}">${statusOf(r)}</span></td>
 <td data-label="Data usage">${bytes(r.vol_used)} <span class="muted">/ ${r.vol_limit ? bytes(r.vol_limit) : "∞"}</span>${r.vol_limit ? '<progress aria-label="Quota used" value="' + r.vol_used + '" max="' + r.vol_limit + '"></progress>' : ""}</td>
 <td data-label="Expiry">${expiryLabel(r)}</td><td data-label="Last connection">${date(r.last_connect)}<small>${esc(r.last_ip || "")}</small></td>
 <td><div class="quick">${rowActions(r)}</div></td></tr>`,
    )
    .join("");
  if (previousRows !== html) {
    $("rows").innerHTML = html;
    previousRows = html;
  }
}
const aliases = {
  groups: "domain-groups",
  profile: "settings",
  rules: "routing",
  admin: "security",
  path: "panel-path",
};
const slug = (id) => aliases[id] || id;
const pages = {
  overview: ["Workspace", "Overview", "dashboard"],
  users: ["Workspace", "Users", "users"],
  subscriptions: ["Workspace", "Subscriptions", "link"],
  inbounds: ["Network", "Inbounds", "incoming"],
  outbounds: ["Network", "Outbounds", "outgoing"],
  groups: ["Network", "Domain groups", "globe"],
  rules: ["Network", "Routing table", "route"],
  dns: ["Network", "DNS", "globe"],
  profile: ["Administration", "Settings", "settings"],
  path: ["Administration", "Panel path", "panel"],
  admin: ["Administration", "Security", "lock"],
  updates: ["Administration", "Updates", "download"],
};
let group,
  current,
  dirty = false;
for (const [id, [category, title, glyph]] of Object.entries(pages)) {
  if (group !== category) {
    group = category;
    $("pages").insertAdjacentHTML("beforeend", `<small>${category}</small>`);
  }
  $("pages").insertAdjacentHTML("beforeend", `<a href="${slug(id)}">${icon(glyph)}${title}</a>`);
}
function drawer(show) {
  $("rail").classList.toggle("open", show);
  $("toggle").setAttribute("aria-expanded", String(show));
  $("shade").hidden = !show;
  document.querySelector("main").inert = show;
  if (show) $("rail").querySelector("button").focus();
}
$("pages").onclick = () => drawer(false);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !$("shade").hidden) {
    drawer(false);
    $("toggle").focus();
  }
});
matchMedia("(min-width: 901px)").onchange = () => drawer(false);
function closeDialog() {
  $("modal").close();
  $("form").replaceChildren();
}
$("modal").oncancel = closeDialog;
function openDialog(title, body) {
  $("form").innerHTML =
    `<div class="dialogHeader row between"><h2 id="title" tabindex="-1">${esc(title)}</h2>
 <button class="flat" type="button" aria-label="Close" onclick="closeDialog()">${icon("close")}</button></div>` +
    body;
  privateFields($("form"));
  $("modal").showModal();
  $("title").focus({ preventScroll: true });
  $("modal").scrollTop = 0;
}
function markDirty() {
  dirty = true;
  const save = $("editor").querySelector("[type=submit]");
  if (save) save.disabled = false;
}
$("editor").oninput = () => {
  if (!["subscriptions", "updates"].includes(current)) markDirty();
};
window.addEventListener("beforeunload", (e) => {
  if (dirty) {
    e.preventDefault();
    e.returnValue = true;
  }
});
function openPage() {
  if (!state || state.setup) return;
  const old = location.hash.slice(1);
  const next = Object.hasOwn(pages, old)
    ? old
    : Object.keys(pages).find((id) => state.path + slug(id) === location.pathname) || "overview";
  if (location.hash || location.pathname === state.path)
    history.replaceState(null, "", state.path + slug(next));
  if (dirty && !confirm("Discard your unsaved changes?")) {
    history.replaceState(null, "", state.path + slug(current));
    return;
  }
  dirty = false;
  closeDialog();
  drawer(false);
  current = next;
  const [category, title] = pages[next];
  document.title = title + " · VanessaVPN";
  $("crumb").textContent = $("pageName").textContent = title;
  $("group").textContent = category;
  for (const a of $("pages").querySelectorAll("a")) {
    if (a.pathname === state.path + slug(next)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  $("overview").hidden = next !== "overview";
  $("accounts").hidden = next !== "users";
  const editor = $("editor");
  editor.hidden = !$("overview").hidden || !$("accounts").hidden;
  editor.replaceChildren();
  editor.onsubmit = (e) => e.preventDefault();
  editor.dataset.section = next;
  $("shortcuts").hidden = !editor.hidden && next !== "profile";
  $("shortcuts").querySelector(".primary").hidden = next === "profile";
  if (next === "subscriptions") {
    subscription(selectedUser);
    selectedUser = null;
  } else if (next === "admin") admin();
  else if (next === "updates") updates();
  else if (next === "path") pathSettings();
  else if (!editor.hidden) settings(next);
  else if (next === "users") {
    $("filter").value = onlineOnly ? "Online" : "";
    $("search").value = "";
    render();
  }
  onlineOnly = false;
  window.scrollTo(0, 0);
}
let onlineOnly = false;
$("onlineLink").onclick = (e) => {
  onlineOnly = !e.metaKey && !e.ctrlKey;
};
function visit(path) {
  history.pushState(null, "", state.path + path);
  openPage();
}
$("main").addEventListener("click", (e) => {
  const a = e.target.closest("a[href]");
  if (
    !a ||
    e.defaultPrevented ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey ||
    e.button !== 0
  )
    return;
  e.preventDefault();
  visit(a.getAttribute("href"));
});
window.addEventListener("popstate", openPage);

function avatar(name) {
  const colors = ["purple", "sea", "gold", "blue", "rose"];
  return `<span class="avatar ${colors[name.charCodeAt(0) % colors.length]}">${esc(name.slice(0, 2).toUpperCase())}</span>`;
}
function dashboard() {
  const users = state.users;
  const connected = users.filter((u) => u.active).length;
  const percent = Math.round((100 * connected) / (users.length || 1));
  $("portion").setAttribute("stroke-dasharray", (state.up ? percent : 0) + " 100");
  $("percent").textContent = state.up ? percent + "%" : "—";
  $("faces").innerHTML =
    users
      .slice(0, 3)
      .map((u) => avatar(u.username))
      .join("") + (users.length > 3 ? `<span class="avatar">+${users.length - 3}</span>` : "");
  const top = users
    .filter((u) => u.vol_used)
    .sort((a, b) => b.vol_used - a.vol_used)
    .slice(0, 10);
  $("bars").innerHTML = top
    .reverse()
    .map(
      (u) =>
        `<span title="${esc(u.username)} · ${bytes(u.vol_used)}" style="height:${Math.max(6, (100 * u.vol_used) / top.at(-1).vol_used)}%"></span>`,
    )
    .join("");
  $("listeners").textContent = Object.values(state.inbounds).join(", ");
  $("resolvers").textContent = state.dns.split(",").join("  ·  ");
  const recent = users
    .filter((u) => u.last_connect)
    .sort((a, b) => b.last_connect - a.last_connect)
    .slice(0, 4);
  const html = recent
    .map(
      (
        u,
      ) => `<button class="recentUser" data-name="${esc(u.username)}" title="Edit user">${avatar(u.username)}
 <b>${esc(u.username)}</b><span class="chip ${u.blocked ? "bad" : u.active ? "good" : ""}">${statusOf(u)}</span><time>${date(u.last_connect)}</time></button>`,
    )
    .join("");
  if ($("recent").innerHTML !== html)
    $("recent").innerHTML =
      html ||
      `<div class="empty"><div class="ico">${icon("activity")}</div><h2>No connections yet</h2><p>Sign-ins will appear here.</p></div>`;
}
$("recent").onclick = (e) => {
  const btn = e.target.closest("[data-name]");
  if (btn) userAction(btn.dataset.name, "edit");
};
function rowActions(r) {
  const actions = [
    ["edit", "edit", "Edit user"],
    ["profile", "download", "Download profile"],
    ["subscription", "link", "Subscription link"],
    ["reset", "reset", "Reset usage"],
    ...(r.active ? [["kick", "exit", "Disconnect"]] : []),
    ["delete", "trash", "Delete user"],
  ];
  return actions
    .map(
      ([op, glyph, text]) =>
        `<button class="flat" data-op="${op}" data-user="${esc(r.username)}" title="${text}" aria-label="${text} · ${esc(r.username)}">${icon(glyph)}</button>`,
    )
    .join("");
}
$("rows").onclick = (e) => {
  const button = e.target.closest("[data-op]");
  if (!button) return;
  const { user, op } = button.dataset;
  userAction(user, op);
};
function userAction(name, op) {
  const r = state.users.find((u) => u.username === name);
  if (!r) {
    msg("This user no longer exists.");
    return closeDialog();
  }
  if (op === "subscription") {
    selectedUser = name;
    visit("subscriptions");
    return;
  }
  if (op === "profile") return downloadProfile(r);
  if (op === "edit") return edit(r);
  const labels = {
    reset: "Reset usage",
    kick: "Disconnect",
    delete: "Delete user",
  };
  const details = {
    reset: "Recorded usage will be cleared. Active session traffic will still count.",
    kick: "This ends the current session. The user can sign in again.",
    delete: "This permanently removes the account and clears its usage history.",
  };
  show(
    op,
    labels[op] + " · " + name,
    `<input type="hidden" name="name" value="${esc(name)}"><p>${details[op]}</p>`,
    labels[op],
  );
}
function show(op, title, fields, submit = "Save changes") {
  const full = op === "admin" || op === "path";
  if (full)
    editorShell(
      title,
      op === "admin"
        ? "Update the password used to access the panel."
        : "Choose the web address of this dashboard.",
      '<div class="fields">' + fields + "</div>",
    );
  else
    openDialog(
      title,
      fields +
        `<p class="bad" role="alert" id="err"></p><div class="row actions"><button type="button" class="flat" onclick="closeDialog()">Cancel</button><button class="${op === "delete" ? "bad" : "primary"}">${submit}</button></div>`,
    );
  $(full ? "editor" : "form").onsubmit = async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(e.target));
    if (["add", "edit"].includes(op)) d.ports = new FormData(e.target).getAll("ports");
    if (d.mode === "fixed") d.expiry = fixedExpiry();
    try {
      await post("change", { op, ...d }, e.submitter);
      if (full) dirty = false;
      if (op === "path")
        return location.replace(location.origin + normalized(d.path) + "panel-path");
      if (op === "admin") return location.reload();
      if (e.submitter.isConnected) closeDialog();
      msg(
        {
          add: "User created",
          delete: "User deleted",
          kick: "Session disconnected",
          reset: "Usage reset",
        }[op] || "Changes saved",
      );
      await refresh();
    } catch (err) {
      if (e.submitter.isConnected) $("err").textContent = err.message;
    }
  };
}
function downloadProfile(user) {
  if (dirty) return msg("Save or discard your changes before downloading.");
  const allowed = Object.entries(state.inbounds).filter(
    ([port]) => !user || user.ports.split(",").includes(port),
  );
  if (!allowed.length) {
    msg("Assign an inbound first.");
    return closeDialog();
  }
  if (!state.users.length) return msg("Add a user before downloading a profile.");
  openDialog(
    "Download profile",
    `
          <label>Inbound<select name="port">${allowed.map(([port, name]) => `<option value="${port}">${esc(name)} · TCP ${publicPort(port)}</option>`).join("")}</select></label>
          <p>All users share this profile and private key. Give it only to trusted users. Each person signs in with their own username and password.</p>
          <p class="bad" id="downloadErr" role="alert"></p>
          <div class="actions row"><button class="primary">Download .ovpn</button></div>`,
  );
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const btn = e.submitter;
    btn.disabled = true;
    btn.innerHTML = '<i class="spin"></i> Preparing profile…';
    try {
      const res = await fetch("profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(Object.fromEntries(new FormData(e.target))),
        signal: AbortSignal.timeout(30000),
      });
      if (res.status === 401) return location.reload();
      if (!res.ok || res.headers.get("Content-Type") !== "application/x-openvpn-profile")
        throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download = state.filename + ".ovpn";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      if (btn.isConnected) closeDialog();
    } catch {
      if (btn.isConnected)
        $("downloadErr").textContent = "Unable to download the profile. Refresh and retry.";
    } finally {
      btn.disabled = false;
      btn.textContent = "Download .ovpn";
    }
  };
}
function edit(r) {
  const t = parts((r?.expire_ts || state.now + 30 * 86400) * 1000);
  show(
    r ? "edit" : "add",
    r ? "Edit user" : "Add user",
    `
 <label>Username<input required name="name" pattern="[a-zA-Z0-9_\\-]{1,32}" value="${esc(r?.username || "")}" autocomplete="off" ${r ? "readonly" : ""}></label>
 <label>${r ? "VPN password (optional, revokes full links)" : "Password"}<input type="password" name="password" minlength="10" maxlength="100" placeholder="10+ ASCII characters, no spaces" autocomplete="off" ${r ? "" : "required"}></label>
 <div class="tools"><button type="button" id="copyName">Copy username</button>
 <button type="button" id="copyPass">Copy entered password</button></div>
 <label>Inbound access</label>
 ${Object.entries(state.inbounds)
   .map(
     ([port, name]) =>
       `<label class="member"><input type="checkbox" name="ports" value="${port}" ${(r?.ports ?? Object.keys(state.inbounds)[0]).split(",").includes(port) ? "checked" : ""}>${esc(name)} · TCP ${publicPort(port)}</label>`,
   )
   .join("")}
 <small>Uncheck all to suspend access.</small>
 <label>Data limit (GiB)<input name="limit" type="number" step="any" min="0" value="${(r?.vol_limit || 0) / 2 ** 30}"></label><small>Use 0 for unlimited data.</small>
 <label>Expiry<select name="mode" id="mode" onchange="toggleMode()">
 <option value="days">Days from first connection</option>
 <option value="fixed">Jalali date and time</option>
 <option value="none">Unlimited</option></select></label>
 <fieldset id="box-days"><label>Duration (days)<input required type="number" min="1" max="36500" name="days" value="${r?.duration_days || 30}"></label>
 <small>${r?.activated_ts ? "Started " + date(r.activated_ts) + " Tehran time" : "Each day lasts 24 hours from the first connection."}</small></fieldset>
 <fieldset id="box-fixed">
 <div class="picker"><select aria-label="Day" id="jd"></select>
 <select aria-label="Month" id="jm" onchange="updateDays()">${options(1, 12, t.month, months)}</select>
 <select aria-label="Year" id="jy" onchange="updateDays()">${options(1348, Math.max(1550, +t.year), t.year)}</select></div>
 <label>Tehran time<input id="jt" required type="time" step="1" value="${r?.expire_ts ? t.hour + ":" + t.minute + ":" + t.second : "23:59:59"}"></label></fieldset>`,
    r ? "Save changes" : "Create user",
  );
  $("copyName").onclick = () => copyValue($("form").elements.namedItem("name").value);
  $("copyPass").onclick = () => copyValue($("form").elements.password.value);
  $("mode").value = !r || r.duration_days ? "days" : r.expire_ts ? "fixed" : "none";
  updateDays();
  $("jd").value = t.day;
  toggleMode();
}
function normalized(path) {
  const value = path.trim().replace(/^\/+|\/+$/g, "");
  return value ? "/" + value + "/" : "/";
}
function pathSettings() {
  show(
    "path",
    "Dashboard address",
    `
 <label>Path<input id="path" name="path" maxlength="128" value="${esc(state.path)}" placeholder="/panel/"></label>
 <small>Use letters, numbers, hyphens and underscores. Enter / to use the root address.</small>
 <p id="preview" style="overflow-wrap:anywhere"></p>
 <button type="button" id="copyAddress">Copy panel URL</button>
 <small>Saving redirects you to the new address and disables the old path.</small>`,
  );
  $("path").oninput = () =>
    ($("preview").textContent = location.origin + normalized($("path").value));
  $("path").oninput();
  $("copyAddress").onclick = () => copyValue($("preview").textContent);
}
let selectedUser;
function subscription(selected) {
  const editor = $("editor");
  const options = state.users
    .map(
      ({ username }) =>
        `<option value="${esc(username)}" ${selected === username ? "selected" : ""}>${esc(username)}</option>`,
    )
    .join("");
  editor.innerHTML = `<section class="card sheet"><div class="intro"><h2>Private account link</h2>
 <p>Anyone with the link can see usage, limits and expiry. Creating a link replaces the previous one.</p></div>
 <div class="fields"><label>User<select id="subscriber" required><option value="">Select a user</option>${options}</select></label>
 <label class="member"><input id="shareAccess" type="checkbox">Include VPN password and OpenVPN downloads</label>
 <small id="accessNote"></small>
 <label>Account URL<input id="subUrl" readonly placeholder="Create a link to share"></label>
 <div class="row actions"><button type="button" class="flat bad" id="revoke">Revoke</button>
 <button type="button" id="copySub" disabled>Copy</button>
 <button type="submit" class="primary" id="issue">Create link</button></div><p id="err" role="status"></p></div></section>`;
  const field = $("subUrl"),
    pick = $("subscriber");
  const access = $("shareAccess");
  pick.onchange = () => {
    access.checked = false;
    access.disabled = !state.users.find((u) => u.username === pick.value)?.can_share;
    $("accessNote").textContent =
      pick.value && access.disabled
        ? "Save the VPN password in Edit user to enable credential sharing."
        : "Anyone with a full link can sign in as this user. Share it privately.";
    field.value = "";
    $("err").textContent = "";
    $("copySub").disabled = true;
    $("issue").disabled = $("revoke").disabled = !pick.value;
  };
  pick.onchange();
  async function issue(revoke) {
    const name = pick.value;
    if (!name || pick.disabled) return;
    if (revoke && !confirm("Revoke the subscription link for " + name + "?")) return;
    pick.disabled = $("issue").disabled = $("revoke").disabled = true;
    try {
      const response = await fetch("subscription", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, revoke, access: access.checked }),
      });
      if (!response.ok) throw Error();
      field.value = (await response.json()).url;
      if (!field.isConnected) return;
      $("copySub").disabled = revoke;
      $("err").textContent = revoke
        ? "Link revoked."
        : "Copy the link now. It cannot be shown again.";
      if (!revoke) field.select();
    } catch {
      if (field.isConnected) $("err").textContent = "Unable to update link.";
    } finally {
      if (field.isConnected) pick.disabled = $("issue").disabled = $("revoke").disabled = false;
    }
  }
  $("editor").onsubmit = (e) => {
    e.preventDefault();
    issue(false);
  };
  $("revoke").onclick = () => issue(true);
  $("copySub").onclick = async () => {
    field.select();
    try {
      await navigator.clipboard.writeText(field.value);
      msg("Link copied");
    } catch {
      msg("Copy the selected link manually.");
    }
  };
}

function choices(items, selected) {
  return Object.entries(items)
    .map(
      ([v, label]) =>
        `<option value="${esc(v)}" ${selected === v ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
}

function admin() {
  show(
    "admin",
    "Admin password",
    '<label>Current password<input type="password" name="old" autocomplete="off" required></label><label>New password<input type="password" name="password" minlength="14" maxlength="128" autocomplete="off" required></label><small>Use at least 14 characters. Saving signs out all admin sessions.</small>',
  );
}
refresh();

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && $("login").hidden) refresh();
});
