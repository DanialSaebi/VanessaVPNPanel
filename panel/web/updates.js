function updates() {
  const r = state.release;
  const editor = $("editor");
  const selected = $("releaseVersion")?.value;
  const versions = r.versions || [];
  const running = r.job.state === "running";
  const status = r.checking
    ? "Checking GitHub…"
    : r.offline
      ? "GitHub unavailable"
      : r.available
        ? "Update available"
        : r.current === r.latest
          ? "Up to date"
          : "Ahead of latest";
  editor.innerHTML = `<section class="card sheet">
          <div class="intro row between" style="flex-wrap:wrap">
            <div><h2>Panel releases</h2><p>Stable releases from GitHub</p></div>
            <button type="button" id="checkRelease">${icon("reset")} Check for updates</button>
          </div>
          <div class="releaseGrid">
            <div><small>Installed</small><strong>v${esc(r.current)}</strong></div>
            <div><small>${r.offline ? "Last known release" : "Latest on GitHub"}</small><strong>${r.latest ? "v" + esc(r.latest) : "—"}</strong></div>
            <span class="chip ${r.offline ? "bad" : "good"}">${status}</span>
          </div>
          <div class="fields">
            <label>Release to install<select id="releaseVersion"></select></label>
            <p id="releaseHelp"></p>
            ${
              r.enabled
                ? ""
                : `<label>Run once in the Compose directory on a systemd server
              <input readonly id="connectCommand" value="docker compose run --rm --no-deps -T panel cat /bundle/connect.sh | sh" />
              <button type="button" class="secondary" id="copyConnect">Copy command</button>
            </label>`
            }
          </div>
          <div class="save">
            <p id="releaseJob" role="status"></p>
            <button class="primary" type="button" id="installRelease">${icon("download")} Install</button>
          </div></section>`;
  if (r.job.events?.length) {
    const log = document.createElement("details");
    log.className = "releaseLog";
    log.open = running || r.job.state === "failed";
    log.innerHTML =
      "<summary>Installation log</summary><ol>" + timeline("install-release", r.job) + "</ol>";
    editor.querySelector(".save").before(log);
  }
  const select = $("releaseVersion"),
    action = $("installRelease");
  if (!r.enabled)
    $("copyConnect").onclick = async () => {
      const field = $("connectCommand");
      try {
        await clipboardText(field.value);
        msg("Command copied.");
      } catch {
        field.select();
      }
    };
  for (const v of versions)
    select.add(
      new Option(
        "v" + v + (v === r.current ? " · Installed" : v === r.latest ? " · Latest" : ""),
        v,
      ),
    );
  select.value = versions.includes(selected) ? selected : r.latest || "";
  select.disabled = !versions.length || running;
  const job = $("releaseJob");
  if (r.job.state)
    job.textContent =
      {
        running: "Installing v" + r.job.version + "… Sign in again after restart.",
        success: "Installed v" + r.job.version + " successfully.",
        failed: installationFailure(r.job),
      }[r.job.state] || "";
  job.classList.toggle("bad", r.job.state === "failed");
  const older = () => select.value.localeCompare(r.current, "en", { numeric: true }) < 0;
  select.onchange = () => {
    const unsupported =
      select.value &&
      select.value.localeCompare("2.2.0", "en", { numeric: true }) < 0 &&
      (state.access.mode !== "auto" || !state.access.challenges.includes("80"));
    action.disabled =
      unsupported || !r.enabled || running || !select.value || select.value === r.current;
    action.textContent =
      select.value && select.value !== r.current ? "Install v" + select.value : "Install";
    $("releaseHelp").textContent = unsupported
      ? "This release requires automatic HTTPS on port 80. Check SSL Manager before downgrading."
      : !r.enabled
        ? "Connect this installation to enable web updates and the vanessa command."
        : !select.value
          ? "Waiting for the release list."
          : older()
            ? "Downgrading may remove features. Create a full backup with vanessa option 4 first."
            : "Settings and the database are backed up before replacement. VPN connections briefly disconnect.";
  };
  select.onchange();
  $("checkRelease").disabled = !!r.checking;
  $("checkRelease").onclick = async () => {
    try {
      await post("check-releases");
      msg("GitHub results are cached for up to one minute.");
      refresh();
    } catch (error) {
      msg(error.message);
    }
  };
  action.onclick = () => {
    const version = select.value;
    openDialog(
      "Install v" + version + "?",
      `
            <p>${older() ? "Older releases may not support your settings or this update page. To sign back in, open the panel base URL. " : ""}
            The update checks the new release before switching. If startup fails, the previous release is restarted. Users will disconnect and you will need to sign in again.</p>
            <p id="releaseError" role="alert" class="bad"></p>
            <div class="row actions"><button class="flat" type="button" onclick="closeDialog()">Cancel</button>
            <button class="primary" type="submit">Confirm installation</button></div>`,
    );
    $("form").onsubmit = async (e) => {
      e.preventDefault();
      try {
        await post("install-release", { version }, e.submitter);
        closeDialog();
        action.disabled = true;
        job.textContent = "Installation requested. Sign in again after restart.";
        refresh();
      } catch (error) {
        if ($("releaseError"))
          $("releaseError").textContent =
            error.name === "TypeError" || error.name === "TimeoutError"
              ? "Lost contact with the panel. Check the installation log before retrying."
              : error.message;
      }
    };
  };
}
