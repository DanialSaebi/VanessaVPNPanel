async function copyValue(value) {
  if (!value) return msg("Nothing to copy.");
  try {
    await navigator.clipboard.writeText(value);
    msg("Copied.");
  } catch {
    msg("Allow clipboard access and try again.");
  }
}
function outboundTools(row, item) {
  row.insertAdjacentHTML(
    "beforeend",
    `
          <div class="tools"><button type="button" class="flat" data-copy>Copy link</button>
          <button type="button" data-json>Link → JSON</button></div>
          <div data-box hidden>
            <textarea spellcheck="false" aria-label="Xray outbound JSON" rows="12" autocomplete="off"></textarea>
            <div class="tools"><button type="button" data-json-copy>Copy JSON</button>
            <button type="button" class="primary" data-link>JSON → Link</button>
            <button type="button" class="flat" data-close>Close</button></div>
          </div>
          <div class="tools"><button type="button" data-health>Check connection</button>
          <button type="button" data-speed>Speed test · 6 MB</button></div>
          <small>Tests use Cloudflare via the saved outbound and reveal its exit IP to Cloudflare.</small>
          <output role="status"></output>`,
  );
  const find = (name) => row.querySelector("[data-" + name + "]");
  const field = row.elements.link,
    box = find("box"),
    json = box.querySelector("textarea");
  const result = row.querySelector("output");
  const report = (text) => (result.textContent = text);
  const send = async (path, body) => {
    const res = await operationFetch(
      path,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(55000),
      },
      path === "diagnose" ? (body.speed ? "speed" : "diagnose") : null,
    );
    if (!res.ok) throw Error(res.status);
    return res.json();
  };
  find("copy").onclick = () => copyValue(field.value);
  find("json-copy").onclick = () => copyValue(json.value);
  json.oninput = () => {
    row.dataset.pending = "yes";
    markDirty();
  };
  async function discard() {
    if (
      row.dataset.pending &&
      !(await decide("Discard JSON edits?", "Your pending changes will be lost.", "Discard"))
    )
      return false;
    delete row.dataset.pending;
    return true;
  }
  find("close").onclick = async () => {
    if (await discard()) {
      box.hidden = true;
      json.value = "";
    }
  };
  find("json").onclick = async () => {
    if (!(await discard())) return;
    box.hidden = false;
    if (!field.value.trim()) {
      json.value = "";
      json.focus();
      return;
    }
    try {
      const data = await send("convert", { link: field.value });
      json.value = JSON.stringify(data.config, null, 2);
      report("Edit the outbound, then apply JSON → Link.");
    } catch {
      report("Unable to convert this link.");
    }
  };
  find("link").onclick = async () => {
    try {
      const data = await send("convert", { config: JSON.parse(json.value) });
      const hash = field.value.indexOf("#");
      field.value = data.link + (hash === -1 ? "" : field.value.slice(hash));
      delete row.dataset.pending;
      box.hidden = true;
      json.value = "";
      markDirty();
      report("Link updated. Save to apply.");
    } catch {
      report("Invalid JSON or options cannot be represented in a VLESS link.");
    }
  };
  field.oninput = () => {
    report("");
    if (!row.dataset.pending) box.hidden = true;
  };
  async function test(speed) {
    if (
      !item.link ||
      field.value !== item.link ||
      item.tag !== row.elements.tag.value ||
      row.dataset.pending
    )
      return report("Save this outbound before testing.");
    find("speed").disabled = find("health").disabled = true;
    report("Testing via Cloudflare…");
    try {
      const d = await send("diagnose", { tag: item.tag, speed });
      const country = d.country
        ? new Intl.DisplayNames(["en"], { type: "region" }).of(d.country)
        : "Unknown location";
      report(
        "Connected · " +
          d.ip +
          " · " +
          country +
          " · HTTPS RTT " +
          d.latency +
          " ms" +
          (speed ? " · ↓ " + d.download + " Mbps · ↑ " + d.upload + " Mbps" : ""),
      );
      const copy = document.createElement("button");
      copy.type = "button";
      copy.textContent = "Copy IP";
      copy.onclick = () => copyValue(d.ip);
      result.append(" ", copy);
    } catch (e) {
      report(
        e.message === "429"
          ? "Another test is running or cooling down. Try again shortly."
          : "Test failed. Check this outbound and Cloudflare availability.",
      );
    } finally {
      find("speed").disabled = find("health").disabled = false;
    }
  }
  find("health").onclick = () => test(false);
  find("speed").onclick = () => test(true);
}
