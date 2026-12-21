const sslLabels = {
  auto: "Automatic HTTPS",
  proxy: "External reverse proxy",
  existing: "Existing Certbot certificate",
  custom: "Custom PEM certificate",
  http: "HTTP only",
};
function certSummary() {
  const a = state.access,
    c = state.certificate;
  if (a.mode === "http") return '<span class="chip bad">Unencrypted HTTP</span>';
  if (a.mode === "proxy") return '<span class="chip">TLS at external proxy</span>';
  if (!c) return '<span class="chip bad">Certificate unavailable</span>';
  const days = Math.ceil((c.to - Date.now()) / 86400000);
  return `<span class="chip ${c.trusted && days > 14 ? "good" : "bad"}">${days > 0 ? days + " days left" : "Expired"} · ${c.trusted ? "Trusted" : "Check trust"}</span>`;
}
function sslStatus() {
  const a = state.access,
    c = state.certificate;
  return `<div class="row between"><b>${sslLabels[a.mode]}</b>${certSummary()}</div><p>${esc(a.origin)}</p>
 ${c ? `<progress max="${c.to - c.from}" value="${Math.max(0, c.to - Date.now())}"></progress><p>Issuer · ${esc(c.issuer || "Unknown")}</p><small>${new Date(c.from).toLocaleDateString()} — ${new Date(c.to).toLocaleDateString()}</small>` : ""}
 <small>Subscription aliases · ${esc(state.aliases?.join(", ") || "None")}</small>`;
}
function sslManager() {
  const a = state.access;
  editorShell(
    "TLS & public access",
    "Changes restart the panel. Keep your current address available until the check finishes.",
    `
 <section class="fields">
 <div class="certificate" id="certInfo">${sslStatus()}</div>
 <label>Access mode<select id="accessMode">${Object.entries(sslLabels)
   .map(([v, label]) => `<option value="${v}" ${v === a.mode ? "selected" : ""}>${label}</option>`)
   .join("")}</select></label>
 <div class="pair"><label>Panel host<input id="accessHost" value="${esc(a.host)}" maxlength="253" required></label>
 <label>Public port<input type="number" min="1" max="65535" id="accessPort" required value="${a.port}"></label></div>
 <div id="autoOptions">ACME uses available TCP ports 80 and 443. Forward at least one directly to this machine. Caddy renews automatically.</div>
 <div id="proxyOptions"><label>Loopback port<input id="backend" type="number" min="1" max="65535" value="${a.backend}"></label><p>Set up HTTPS on the local proxy first. Use the matching example.</p><pre id="examples"></pre><button type="button" id="copyProxy">Copy examples</button></div>
 <p id="certbotOptions">Read fullchain.pem and privkey.pem from /etc/letsencrypt/live/&lt;panel host&gt;/. Certbot renews on the host. Changes are checked every 15 minutes.</p>
 <div id="customOptions"><label>Full chain (.pem)<input id="chainFile" type="file"></label><label>Unencrypted private key (.pem)<input id="keyFile" type="file"></label><small>Include all active subscription domains in the certificate. Upload replacements before expiry.</small></div>
 <div id="httpOptions"><p class="bad">HTTP exposes passwords and subscription links to anyone who can read traffic. Use a private tunnel.</p><label class="member"><input type="checkbox" id="expose" ${a.publicHTTP ? "checked" : ""}>Bind all interfaces instead of loopback</label></div>
 <output id="accessURL"></output>
 <small id="accessHint"></small></section>`,
    ["existing", "auto"].includes(a.mode)
      ? '<button type="button" id="renew">Reload certificate</button>'
      : "",
  );
  const form = $("editor");
  if (a.mode === "auto") {
    const save = form.querySelector("[type=submit]");
    save.disabled = false;
    save.textContent = "Detect ports & apply";
  }
  const update = () => {
    const mode = $("accessMode").value;
    for (const [name, id] of Object.entries({
      http: "http",
      auto: "auto",
      existing: "certbot",
      proxy: "proxy",
      custom: "custom",
    }))
      $(id + "Options").hidden = name !== mode;
    $("backend").disabled = mode !== "proxy";
    const host = $("accessHost").value.toLowerCase().trim();
    $("examples").textContent = state.proxyExample
      .replaceAll("127.0.0.1:" + a.backend, "127.0.0.1:" + $("backend").value)
      .replaceAll(a.host, host);
    $("accessURL").textContent =
      (mode === "http" ? "http" : "https") +
      "://" +
      host +
      ":" +
      $("accessPort").value +
      state.path +
      "ssl";
    $("accessHint").textContent = !state.release.enabled
      ? "Enable host management in Updates first."
      : mode === "auto" && a.mode === "auto"
        ? "Current challenge ports · " + a.challenges
        : "";
  };
  $("accessMode").onchange = () => {
    const m = $("accessMode").value;
    form.querySelector("[type=submit]").textContent =
      m === "auto" ? "Detect ports & apply" : "Save changes";
    $("accessPort").value =
      m === a.mode ? a.port : m === "proxy" ? 443 : m === "http" ? 8080 : 9443;
    $("accessHost").value = m === "http" && !$("expose").checked ? "127.0.0.1" : a.host;
    update();
  };
  for (const field of form.querySelectorAll("input,select")) field.oninput = update;
  update();
  $("copyProxy").onclick = () => copyValue($("examples").textContent);
  const submit = async (data, target) => {
    if (!state.release.enabled) throw Error("Enable host management in Updates first.");
    const response = await operationFetch(
      "ssl",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      },
      target ? "access" : "certificate",
      target,
    );
    if (!response.ok) throw Error("Check certificate, port bindings, hostname and host service.");
    dirty = false;
    $("err").textContent = target
      ? "If verification fails, return to the previous address."
      : "Certificate reloaded. Renewal follows the issuer schedule.";
  };
  if ($("renew"))
    $("renew").onclick = async () => {
      try {
        await submit({ action: "reload" });
      } catch (e) {
        $("err").textContent = e.message;
      }
    };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const mode = $("accessMode").value,
      host = $("accessHost").value.trim().toLowerCase(),
      port = +$("accessPort").value,
      backend = +$("backend").value,
      publicHTTP = $("expose").checked;
    const data = {
      action: "apply",
      host,
      port,
      backend,
      mode,
      publicHTTP,
      confirmHTTP: mode === "http",
    };
    if (!/^[a-z0-9.-]+$/.test(host)) return ($("err").textContent = "Enter a valid host.");
    if (mode === "http" && !publicHTTP && !["localhost", "127.0.0.1"].includes(host))
      return ($("err").textContent = "Use 127.0.0.1 for loopback.");
    const target = $("accessURL").textContent;
    if (
      !(await decide(
        "Change panel access?",
        target +
          "\nYou will be signed out. A change of protocol or port requires new subscription URLs." +
          (mode === "http"
            ? "\nTraffic will be unencrypted." +
              (publicHTTP ? " All interfaces will accept HTTP." : "")
            : ""),
        "Apply & restart",
      ))
    )
      return;
    e.submitter.disabled = true;
    try {
      if (mode === "custom") {
        if (
          location.protocol !== "https:" &&
          !["localhost", "127.0.0.1"].includes(location.hostname)
        )
          throw Error("Upload private keys only over HTTPS or loopback.");
        for (const [k, id] of [
          ["cert", "chainFile"],
          ["key", "keyFile"],
        ]) {
          const file = $(id).files[0];
          if (!file || file.size > 48000) throw Error("Select both PEM files (up to 48 KB each).");
          data[k] = await file.text();
        }
      }
      await submit(data, target);
    } catch (error) {
      $("err").textContent = error.message;
      e.submitter.disabled = false;
    }
  };
}
