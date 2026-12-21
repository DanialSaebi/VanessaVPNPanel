function editorShell(title, copy, body, extra = "") {
  $("editor").innerHTML = `<div class="card sheet">
    <div class="intro row between"><div><h2>${title}</h2><p>${copy}</p></div>${extra}</div>
    ${body}
    <div class="save"><p class="bad" role="alert" id="err"></p>
    <div class="row"><button type="button" class="flat" id="resetPage">Discard</button>
    <button class="primary" type="submit" disabled>Save changes</button></div></div></div>`;
  privateFields($("editor"));
  $("resetPage").onclick = () => {
    dirty = false;
    openPage();
  };
}
async function settings(section) {
  const editor = $("editor");
  editor.innerHTML = '<p id="loading" class="row"><i class="spin"></i>Loading…</p>';
  const loading = $("loading");
  let cfg;
  try {
    const res = await fetch("connection", {
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (res.status === 401) return location.reload();
    if (!res.ok) throw Error();
    cfg = await res.json();
  } catch {
    loading.innerHTML =
      'Unable to load settings. <button type="button" onclick="openPage()">Retry</button>';
    return;
  }
  if (!loading.isConnected) return;
  const tags = Object.fromEntries(cfg.outbounds.map((o) => [o.tag, o.tag]));
  const ports = {
    "": "All inbounds",
    ...Object.fromEntries(
      Object.entries(cfg.inbounds).map(([port, name]) => [port, name + " · " + publicPort(port)]),
    ),
  };
  const kinds = {
    sites: "Domains",
    ip: "IPs / CIDRs",
    ...Object.fromEntries(cfg.groups.map((g) => ["group:" + g.name, "Group · " + g.name])),
    "iran-sites": "Iranian sites",
    "iran-ip": "Iranian IPs",
    all: "All traffic",
  };
  const [title, copy, action] = {
    outbounds: [
      "VLESS connections",
      "VLESS links are checked by Xray. An empty default blocks unmatched traffic.",
      "Add outbound",
    ],
    inbounds: [
      "OpenVPN listeners",
      "Open the TCP port in your firewall. Changing ports reconnects VPN users. Download updated profiles after a change.",
      "Add inbound",
    ],
    groups: [
      "Domain groups",
      "Choose a group under Match in the routing table. Subdomains are included.",
      "Add group",
    ],
    rules: [
      "Rule priority",
      "The first matching rule wins. Unmatched traffic uses the default outbound.",
      "Add rule",
    ],
    dns: [
      "Resolver settings",
      "Changing server addresses reconnects users. Encrypted DNS follows the routing table.",
    ],
    profile: [
      "Domains & OpenVPN profile",
      "The profile includes the shared client certificate. Each user signs in with their own credentials.",
    ],
  }[section];
  editorShell(
    title,
    copy,
    '<div id="entries"></div>',
    action ? `<button type="button" id="addEntry">${icon("plus")}${action}</button>` : "",
  );
  const entries = $("entries");
  const rows = () => Array.from(entries.children);
  function append(item = {}) {
    const row = document.createElement("fieldset");
    const fixed = section === "outbounds" ? item.tag === "default" : false;
    const remove = fixed
      ? ""
      : `<button type="button" class="flat" title="Remove" aria-label="Remove">${icon("trash")}</button>`;
    if (section === "groups") {
      const uses = cfg.rules.filter((rule) => rule.kind === "group:" + item.name).length;
      row.innerHTML = `<div class="row"><i class="ico">${icon("globe")}</i><div class="grow"><b>${esc(item.name || "New group")}</b>
            <small>${uses} routing rule${uses === 1 ? "" : "s"}</small></div>${uses ? "" : remove}</div>
            <label>Group name<input name="name" required maxlength="48" ${uses ? "readonly" : ""} value="${esc(item.name || "")}"></label>
            <label>Domains<textarea name="domains" required spellcheck="false" placeholder="example.org, example.net">${esc((item.domains || "").split(/[,\s]+/).join("\n"))}</textarea></label>`;
    } else if (section === "outbounds") {
      let host = "",
        detail = "VLESS";
      try {
        const url = new URL(item.link);
        host = url.host;
        const params = url.searchParams;
        detail +=
          " · " +
          (params.get("type") || params.get("network") || "tcp").toUpperCase() +
          " · " +
          (params.get("security") || "none").toUpperCase();
      } catch {}
      row.innerHTML = `<div class="row"><i class="ico">${icon("outgoing")}</i><div class="grow"><b>${esc(host || "New connection")}</b><small>${esc(detail)}</small></div>${remove}</div>
      <label>Name<input name="tag" required maxlength="32" value="${esc(item.tag || "")}" ${fixed ? "readonly" : ""} placeholder="e.g. warp"></label>
      <label>VLESS link<div class="secret"><input type="text" data-masked name="link" autocomplete="off" spellcheck="false" ${fixed ? "" : "required"} value="${esc(item.link || "")}" placeholder="vless://"><button class="flat" type="button" aria-label="Show link">${icon("eye")}</button></div></label>`;
      outboundTools(row, item);
      const reveal = row.querySelector(".secret button");
      reveal.onclick = () => {
        const field = row.elements.link;
        const hidden = field.type === "password" || field.hasAttribute("data-masked");
        if (CSS.supports("-webkit-text-security", "disc"))
          field.toggleAttribute("data-masked", !hidden);
        else field.type = hidden ? "text" : "password";
        reveal.setAttribute("aria-label", hidden ? "Hide link" : "Show link");
        field.focus();
      };
    } else if (section === "inbounds") {
      const available = Array.from({ length: 8 }, (_, i) => String(8443 + i)).filter(
        (p) => !cfg.inbounds[p] && !rows().some((r) => r.elements.port.value === p),
      );
      if (!item.port && !available.length) {
        msg("Save deletions before adding another inbound. Up to eight are supported.");
        return;
      }
      const count = state.members?.[item.port] || 0;
      row.innerHTML = `<div class="row"><i class="ico">${icon("incoming")}</i><div class="grow"><b>OpenVPN</b><small>${count} assigned user${count === 1 ? "" : "s"}</small></div>${remove}</div>
       <label>Name<input required name="name" maxlength="32" value="${esc(item.name || "")}" placeholder="Listener name"></label>
       <input type="hidden" name="port" value="${item.port || available[0]}">
       <label>TCP port<input name="tcp" type="number" min="1" max="65535" required placeholder="1194" value="${item.port ? publicPort(item.port) : ""}"></label>`;
    } else {
      row.innerHTML = `<div class="row order"><b></b>
        <button type="button" class="flat" title="Move up" aria-label="Move up">${icon("up")}</button>
        <button type="button" class="flat" title="Move down" aria-label="Move down">${icon("down")}</button>${remove}</div>
        <label>Inbound<select name="port">${choices(ports, item.port || "")}</select></label>
        <label>Match<select name="kind">${choices(kinds, item.kind)}</select></label>
        <label>Outbound<select name="tag">${choices(tags, item.tag)}</select></label>
        <label class="dest">Destinations<input name="value" value="${esc(item.value || "")}"></label>`;
      for (const up of [true, false]) {
        row.querySelector(up ? '[title="Move up"]' : '[title="Move down"]').onclick = () => {
          const sibling = up ? row.previousElementSibling : row.nextElementSibling;
          if (!sibling) return;
          if (up) sibling.before(row);
          else sibling.after(row);
          markDirty();
          row.scrollIntoView({ block: "nearest" });
        };
      }
      const { kind, value } = row.elements;
      kind.onchange = () => {
        value.required = ["sites", "ip"].includes(kind.value);
        value.parentElement.hidden = !value.required;
        value.placeholder =
          kind.value === "sites" ? "example.org, example.net" : "192.0.2.0/24, 198.51.100.1";
      };
      kind.onchange();
    }
    privateFields(row);
    entries.append(row);
    const removeButton = row.querySelector('[title="Remove"]');
    if (removeButton)
      removeButton.onclick = () => {
        row.remove();
        markDirty();
      };
    return row;
  }
  if (section === "dns") {
    entries.innerHTML = `<label>DNS servers<input name="dns" required value="${esc(cfg.dns)}"></label><small>Up to three IPv4 addresses, separated by commas.</small>
      <label>DNS outbound<select name="dnsRoute">${choices({ "": "Follow routing table", ...tags }, cfg.dnsRoute)}</select></label>
      <small>This route takes priority for TCP and UDP port 53.</small>`;
  } else if (section === "profile") {
    entries.innerHTML = `<label>Filename<div class="filename row"><input name="filename" required maxlength="63" value="${esc(cfg.filename)}"><span>.ovpn</span></div></label>
    <small>Save your changes before downloading.</small>
    <label>Panel domain<input required maxlength="253" name="panel" value="${esc(state.domain)}"></label>
    <label>VPN domain or IP<input required maxlength="253" name="vpn" value="${esc(state.vpnDomain)}"></label>
    <small>Use a separate DNS-only VPN hostname. The host is a profile default. Existing profiles still work while their address and port reach this server. Keep old panel DNS records for existing subscription links.</small>
    <div class="tools"><output id="nextAddress"></output><button type="button" class="flat" id="copyNext">Copy address</button></div>`;
    const address = () =>
      location.protocol +
      "//" +
      editor.elements.panel.value.trim().toLowerCase() +
      (location.port ? ":" + location.port : "") +
      state.path;
    editor.elements.panel.oninput = () => ($("nextAddress").textContent = address());
    editor.elements.panel.oninput();
    $("copyNext").onclick = () => copyValue(address());
  } else {
    if (section === "inbounds")
      Object.entries(cfg.inbounds).forEach(([port, name]) => append({ port, name }));
    else cfg[section].forEach(append);
    $("addEntry").onclick = () => {
      const row = append();
      if (!row) return;
      markDirty();
      row.querySelector("input,select").focus();
      row.scrollIntoView({ block: "center" });
    };
  }
  editor.onsubmit = async (e) => {
    e.preventDefault();
    if (entries.querySelector("[data-pending]"))
      return ($("err").textContent = "Apply or close the JSON editor before saving.");
    const out = { ...cfg };
    const values = rows().map((row) =>
      Object.fromEntries(
        Array.from(row.elements || [])
          .filter((f) => f.name)
          .map((f) => [f.name, f.value.trim()]),
      ),
    );
    if (section === "dns" || section === "profile") {
      Object.assign(out, Object.fromEntries(new FormData(editor)));
      out.filename = out.filename.trim().replace(/\.ovpn$/i, "");
    } else if (section === "inbounds") {
      out.inbounds = Object.fromEntries(values.map((v) => [v.port, v.name]));
      out.publicPorts = Object.fromEntries(values.map((v) => [v.port, Number(v.tcp)]));
      if (!values.length) return ($("err").textContent = "Keep at least one inbound.");
      if (
        new Set(Object.values(out.publicPorts)).size !== values.length ||
        Object.keys(out.inbounds).length !== values.length
      )
        return ($("err").textContent = "Choose distinct ports.");
    } else out[section] = values;
    try {
      // Saving sends the full gateway configuration. Avoid overwriting changes from another page.
      const latest = await fetch("connection", {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (latest.status === 401) return refresh();
      if (!entries.isConnected) return;
      if (!latest.ok || JSON.stringify(await latest.json()) !== JSON.stringify(cfg)) {
        $("err").textContent =
          "Settings have changed or could not be verified. Discard and reload before saving.";
        return;
      }
      const changed =
        section === "profile" &&
        (out.panel.trim() !== state.domain || out.vpn.trim() !== state.vpnDomain);
      if (changed) {
        const panel = out.panel.trim().toLowerCase(),
          vpn = out.vpn.trim().toLowerCase();
        if (panel !== state.domain && state.access.mode !== "auto")
          return ($("err").textContent = "Change the public hostname in SSL Manager.");
        if (
          panel !== state.domain &&
          !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(panel)
        )
          return ($("err").textContent = "Enter a panel hostname and a VPN hostname or IP.");
        if (!state.release.enabled)
          return ($("err").textContent = "Enable the host service in Updates first.");
        if (
          !(await decide(
            "Change domains?",
            $("nextAddress").textContent +
              "\n\nConfirm DNS is ready. This restarts the panel and signs you out.",
            "Apply and restart",
          ))
        )
          return;
        try {
          if (out.filename !== cfg.filename)
            await post("change", { op: "filename", filename: out.filename });
          await post("domains", { panel, vpn }, e.submitter);
          dirty = false;
          const link = document.createElement("a");
          link.href = $("nextAddress").textContent;
          link.textContent = link.href;
          $("err").replaceChildren(
            "Applying domains. Sign in shortly at ",
            link,
            ". If TLS fails, use the previous address.",
          );
        } catch {
          $("err").textContent = "Could not apply domains. Check the host service and filename.";
        }
        return;
      }
      await post(
        "change",
        section === "profile"
          ? { op: "filename", filename: out.filename }
          : { op: "config", ...out },
        e.submitter,
      );
      if (entries.isConnected) {
        dirty = false;
        openPage();
      }
      msg("Changes saved");
      await refresh();
    } catch {
      if (entries.isConnected)
        $("err").textContent = {
          groups:
            "Use unique names and valid domains. Remove routing references before deleting a group.",
          dns: "Check your resolver addresses.",
          profile: "Use letters, numbers, spaces, periods, underscores and hyphens.",
          inbounds:
            "Choose unused TCP ports, check the host service and remove rules or templates referencing deleted inbounds.",
          outbounds:
            "Check names and VLESS links. Remove routing and DNS references before deleting an outbound.",
          rules: "Check destinations and outbound names. Iran rules require the Iran lists.",
        }[section];
    }
  };
}
