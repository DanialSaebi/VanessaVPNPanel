function decide(title, details, label) {
  const dialog = $("decision");
  if (dialog.open) return Promise.resolve(false);
  dialog.returnValue = "cancel";
  dialog.querySelector(".noticeMark").innerHTML = icon("lock");
  $("question").textContent = title;
  $("reason").textContent = details;
  $("accept").textContent = label;
  return new Promise((resolve) => {
    dialog.onclose = () => resolve(dialog.returnValue === "yes");
    dialog.showModal();
  });
}

async function shareUser(user, copyOnly = false, action = "read", access = false) {
  const name = user.username;
  try {
    const response = await post("subscription", { name, action, access, qr: !copyOnly });
    const data = await response.json();
    if (current !== "users") return;
    if (copyOnly && data.url) {
      try {
        await navigator.clipboard.writeText(data.url);
        return msg("Subscription link copied.");
      } catch {
        return shareUser(user);
      }
    }
    const note = data.url
      ? data.access
        ? "Full access · Password and OpenVPN profile"
        : "Account status only"
      : data.active
        ? "This older link still works. Replace it to generate a new QR code."
        : "No active link.";
    openDialog(
      "Subscription · " + name,
      `
 <div class="shareCard">
 ${data.url ? `<div class="qrImage">${data.qr}</div><code>${esc(data.url)}</code><button type="button" class="primary" id="copySub">${icon("link")} Copy link</button>` : ""}
 <p>${note}</p></div>
 <label class="member"><input id="fullLink" type="checkbox" ${user.can_share ? "checked" : "disabled"}> Include password and profile in new link</label>
 ${user.can_share ? "" : "<small>Set a VPN password in Edit user to enable full access.</small>"}
 <div class="row actions">${data.active ? '<button type="button" class="flat bad" id="revoke">Revoke</button>' : ""}
 <button type="button" id="rotate">${data.active ? "Replace link" : "Create link"}</button></div>`,
    );
    if (data.url) $("copySub").onclick = () => copyValue(data.url);
    if (data.active)
      $("revoke").onclick = async () => {
        if (
          await decide("Revoke link?", "The current link and QR code will stop working.", "Revoke")
        )
          shareUser(user, false, "revoke");
      };
    $("rotate").onclick = async () => {
      const full = $("fullLink").checked;
      if (
        await decide(
          data.active ? "Replace link?" : "Create link?",
          (data.active ? "The previous link will stop working. " : "") +
            (full
              ? "Anyone with this link can sign in as " + name + "."
              : "The new link shows account status only."),
          "Continue",
        )
      )
        shareUser(user, false, "replace", full);
    };
  } catch (error) {
    msg(error.message);
  }
}

function backups() {
  const editor = $("editor");
  editor.innerHTML = `<section class="card sheet"><div class="intro"><h2>Encrypted backup</h2>
 <p>Users, usage, subscriptions and routing settings. For certificates, admin access and Docker images, use the full backup in vanessa.</p></div>
 <div class="fields">
 <label>Backup passphrase<input data-masked type="text" id="phrase" minlength="14" maxlength="256" required autocomplete="off"></label>
 <small>Use at least 14 characters. Keep this passphrase separately. It cannot be recovered.</small>
 <div class="backupGrid">
 <div><i class="noticeMark">${icon("download")}</i><h2>Download</h2><p>Create a compact, encrypted copy of the current data.</p>
 <button class="primary" type="submit" id="exportFile">Download backup</button></div>
 <div><i class="noticeMark">${icon("archive")}</i><h2>Restore</h2><p>Disconnect users first. Inbound IDs must match. Server domains and public ports stay unchanged.</p>
 <input aria-label="Select backup" id="restoreFile" type="file" accept=".vvp"><button id="importFile" type="submit" disabled>Restore backup</button></div>
 </div><p role="status" id="backupResult"></p></div></section>`;
  privateFields(editor);
  const file = $("restoreFile"),
    save = $("exportFile"),
    load = $("importFile"),
    result = $("backupResult"),
    phrase = $("phrase");
  file.onchange = () => (load.disabled = !file.files.length);
  editor.onsubmit = async (e) => {
    e.preventDefault();
    const restore = e.submitter === load;
    const source = file.files[0];
    if (restore && (!source || source.size > 8388608))
      return (result.textContent = "Select a .vvp file up to 8 MiB.");
    if (
      restore &&
      !(await decide(
        "Replace users and settings?",
        source.name +
          "\nThis overwrites current users, usage, subscription links and network settings. Download a backup first.",
        "Restore",
      ))
    )
      return;
    if (!result.isConnected) return;
    save.disabled = load.disabled = file.disabled = phrase.disabled = true;
    result.textContent = restore ? "Restoring…" : "Preparing backup…";
    try {
      let archive;
      if (restore)
        archive = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result.split(",")[1]);
          reader.onerror = reject;
          reader.readAsDataURL(source);
        });
      const response = await fetch(restore ? "restore" : "backup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ archive, phrase: phrase.value }),
      });
      if (response.status === 409)
        return (result.textContent = "Disconnect all VPN users before restoring.");
      if (!response.ok) throw Error();
      const data = await response.json();
      if (restore) {
        result.textContent = "Restored " + data.count + " users and network settings.";
        file.value = "";
        await refresh();
      } else {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([Uint8Array.from(atob(data.archive), (c) => c.charCodeAt(0))]),
        );
        link.download = "VanessaVPN-" + new Date().toISOString().slice(0, 10) + ".vvp";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        result.textContent = "Backup ready.";
      }
      phrase.value = "";
    } catch {
      result.textContent = restore
        ? "Restore failed. Check the passphrase, file and inbound IDs."
        : "Backup failed. Check your session and try again.";
    } finally {
      save.disabled = file.disabled = phrase.disabled = false;
      load.disabled = !file.files.length;
    }
  };
}
