let events,
  watchdog,
  retryLive = 0,
  directoryPage = 1,
  debounceUsers;
const picks = new Set();
function viewQuery() {
  const view = location.pathname.split("/").pop() || "overview";
  const p = new URLSearchParams({ view });
  if (view === "users") {
    const [sort, desc] = ($("order")?.value || "username").split(":");
    Object.entries({
      q: $("search").value,
      filter: $("filter").value,
      size: $("size")?.value || 25,
      sort,
      desc: desc || 0,
      page: directoryPage,
    }).forEach(([k, v]) => p.set(k, v));
  }
  return p.toString();
}
function stopEvents() {
  clearTimeout(watchdog);
  events?.close();
  events = null;
}
function connectEvents(key) {
  stopEvents();
  if (!window.EventSource || document.hidden || Date.now() < retryLive || !state || state.setup)
    return;
  const source = (events = new EventSource("events?" + key));
  function fail() {
    if (source !== events) return;
    stopEvents();
    retryLive = Date.now() + 60000;
    clearTimeout(pollTimer);
    pollTimer = setTimeout(refresh, 1000);
  }
  function watch() {
    clearTimeout(watchdog);
    watchdog = setTimeout(fail, 12000);
  }
  watch();
  source.onerror = fail;
  source.addEventListener("expired", fail);
  source.onmessage = (e) => {
    if (key !== viewQuery() || events !== source) return fail();
    watch();
    const next = JSON.parse(e.data);
    if (busy) return fail();
    if (next.newPoints) {
      next.history = [...(state.history || []), ...next.newPoints].slice(-180);
      delete next.newPoints;
    }
    refresh(next);
  };
}
function filterUsers(page = 1) {
  directoryPage = page;
  stopEvents();
  clearTimeout(debounceUsers);
  debounceUsers = setTimeout(refresh, 180);
}
function renderPager() {
  if (!$("order")) {
    $("directoryTools").innerHTML =
      `<label class="row"><input type="checkbox" class="pick" id="pickAll"> Page</label>
 <select aria-label="Sort" id="order"><option value="username">Username</option><option value="vol_used:1">Highest usage</option><option value="expire_ts">Expiry</option><option value="last_connect:1">Last connection</option></select>
 <select aria-label="Page size" id="size"><option>25</option><option>50</option><option>100</option></select>
 <button id="managePicks">Bulk actions</button><button class="flat" id="clearPicks">Clear</button>`;
    $("pickAll").onchange = () => {
      for (const r of state.users)
        if ($("pickAll").checked) picks.add(r.username);
        else picks.delete(r.username);
      render();
    };
    $("clearPicks").onclick = () => {
      picks.clear();
      render();
    };
    $("managePicks").onclick = bulkActions;
    $("order").onchange = $("size").onchange = () => filterUsers();
    $("rows").onchange = (e) => {
      if (!e.target.matches(".pick")) return;
      const el = e.target;
      if (el.checked) picks.add(el.value);
      else picks.delete(el.value);
      render();
    };
  }
  $("pickAll").checked = !!state.users.length && state.users.every((u) => picks.has(u.username));
  $("managePicks").textContent = "Manage " + picks.size;
  $("managePicks").disabled = !picks.size || picks.size > 100;
  $("clearPicks").hidden = !picks.size;
  const html = `<span>${state.matched || 0} users · Page ${state.page || 1} of ${state.pages || 1}</span><div class="row"><button id="prevUsers" ${state.page > 1 ? "" : "disabled"}>Previous</button><button id="nextUsers" ${state.page < state.pages ? "" : "disabled"}>Next</button></div>`;
  if ($("pager").dataset.html !== html) {
    $("pager").dataset.html = html;
    $("pager").innerHTML = html;
    $("prevUsers").onclick = () => filterUsers(state.page - 1);
    $("nextUsers").onclick = () => filterUsers(state.page + 1);
  }
}
function bulkActions() {
  const names = [...picks];
  openDialog(
    "Manage " + names.length + " accounts",
    `<label>Action<select id="batch"><option value="extend">Extend duration (days)</option><option value="quota">Add data (GiB)</option><option value="reset">Reset usage</option><option value="kick">Disconnect</option><option value="suspend">Suspend access</option><option value="delete">Delete permanently</option></select></label><label id="amountLabel">Amount<input type="number" id="amount" min="1" max="36500" value="30" required></label><small>Extensions and top-ups require a finite duration or quota on every selected account.</small><p class="bad" id="batchError"></p><button class="primary">Review changes</button>`,
  );
  $("batch").onchange = () => {
    $("amount").disabled = $("amountLabel").hidden = !["extend", "quota"].includes(
      $("batch").value,
    );
  };
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const action = $("batch").value,
      value = +$("amount").value;
    if (
      !(await decide(
        $("batch").selectedOptions[0].textContent +
          ($("amount").disabled ? "" : " · " + value) +
          "?",
        (action === "suspend"
          ? "All inbound memberships will be removed.\n"
          : action === "reset"
            ? "Active session traffic still counts.\n"
            : "") + names.join(", "),
        "Apply to " + names.length,
      ))
    )
      return;
    try {
      await post("bulk", { action, names, value }, e.submitter);
      picks.clear();
      closeDialog();
      await refresh();
      msg("Accounts updated");
    } catch {
      $("batchError").textContent =
        "Check selected accounts and limits. No batch changes were confirmed.";
    }
  };
}
function detailsDrawer(r) {
  openDialog(
    esc(r.username),
    `<div class="row">${avatar(r.username)} <span class="chip">${statusOf(r)}</span></div>
 <div class="detailList"><small>Active sessions</small><b>${r.sessions}</b><small>Last IP</small><b>${esc(r.last_ip || "—")}</b><small>Last connection</small><b>${date(r.last_connect)}</b><small>Usage</small><b>${bytes(r.vol_used)} / ${r.vol_limit ? bytes(r.vol_limit) : "∞"}</b><small>Inbounds</small><b>${esc(
   r.ports
     .split(",")
     .map((k) => state.inbounds[k])
     .filter(Boolean)
     .join(", ") || "None",
 )}</b><small>Expires</small><b>${expiryLabel(r)}</b></div><div class="row"><button type="button" id="editDetails">Edit</button><button type="button" class="primary" id="detailsLink">Subscription</button></div>`,
  );
  $("modal").classList.add("detailsDrawer");
  $("editDetails").onclick = () => {
    closeDialog();
    edit(r);
  };
  $("detailsLink").onclick = () => {
    closeDialog();
    shareUser(r);
  };
}
function templatePage() {
  const plans = state.templates || [];
  $("editor").innerHTML =
    `<div class="card sheet"><div class="intro row between"><h2>Account defaults</h2><button class="primary" type="button" id="addPlan">Add template</button></div><div class="fields">${plans.map((p, i) => `<div class="row between plan"><div><b>${esc(p.name)}</b><small>${p.limit ? p.limit + " GiB" : "Unlimited data"} · ${p.days ? p.days + " days from first connection" : "No expiry"}</small></div><div class="row"><button type="button" data-plan="${i}">Edit</button><button class="bad" type="button" data-remove="${i}">Delete</button></div></div>`).join("") || "Save quotas, durations and inbounds for new users."}</div></div>`;
  async function save(items) {
    try {
      await post("templates", { items });
      closeDialog();
      dirty = false;
      await refresh();
      templatePage();
      msg("Templates saved");
    } catch {
      msg("Check duplicate names and inbound access.");
    }
  }
  function editPlan(i) {
    const p = plans[i] || {
      name: "",
      days: 30,
      limit: 50,
      ports: [Object.keys(state.inbounds)[0]],
    };
    openDialog(
      plans[i] ? "Edit template" : "Add template",
      `<label>Name<input name="title" maxlength="50" required value="${esc(p.name)}"></label><label>Data (GiB)<input name="limit" type="number" min="0" step="any" value="${p.limit}" required></label><label>Days from first connection<input name="days" type="number" min="0" max="36500" value="${p.days}" required></label><small>Zero means unlimited.</small>${Object.entries(
        state.inbounds,
      )
        .map(
          ([k, v]) =>
            `<label class="member"><input type="checkbox" name="ports" value="${k}" ${p.ports.includes(k) ? "checked" : ""}>${esc(v)}</label>`,
        )
        .join("")}<button class="primary">Save template</button>`,
    );
    $("form").onsubmit = (e) => {
      e.preventDefault();
      const f = new FormData(e.target),
        items = [...plans];
      items[i] = {
        name: f.get("title").trim(),
        days: +f.get("days"),
        limit: +f.get("limit"),
        ports: f.getAll("ports"),
      };
      save(items);
    };
  }
  $("addPlan").onclick = () => editPlan(plans.length);
  $("editor")
    .querySelectorAll("[data-plan]")
    .forEach((b) => (b.onclick = () => editPlan(+b.dataset.plan)));
  $("editor")
    .querySelectorAll("[data-remove]")
    .forEach(
      (b) =>
        (b.onclick = async () => {
          if (await decide("Delete template?", plans[b.dataset.remove].name, "Delete"))
            save(plans.filter((_, i) => i !== +b.dataset.remove));
        }),
    );
}
function templatePicker() {
  const plans = state.templates || [];
  if (!plans.length) return;
  $("form")
    .querySelector(".dialogHeader")
    .insertAdjacentHTML(
      "afterend",
      `<label>Template<select id="applyPlan"><option value="">Custom</option>${plans.map((p, i) => `<option value="${i}">${esc(p.name)}</option>`).join("")}</select></label>`,
    );
  $("applyPlan").onchange = (e) => {
    const p = plans[e.target.value];
    if (!p) return;
    $("mode").value = p.days ? "days" : "none";
    toggleMode();
    $("form").elements.days.value = p.days || 30;
    $("form").elements.limit.value = p.limit;
    $("form")
      .querySelectorAll("[name=ports]")
      .forEach((el) => (el.checked = p.ports.includes(el.value)));
  };
}
