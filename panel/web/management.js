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
        await clipboardText(data.url);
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
  editor.innerHTML = `<section class="card sheet"><div class="intro"><h2>Panel backup</h2>
 <p>Users, usage, subscriptions and routing settings. For certificates, admin access and Docker images, use the full backup in vanessa.</p></div>
 <div class="fields">
 <label hidden id="legacyPhrase">Passphrase for this older backup<input data-masked type="text" id="phrase" maxlength="256" autocomplete="off"></label>
 <small>Keep this file private. It contains account credentials, subscription links and network settings in an unencrypted archive.</small>
 <div class="backupGrid">
 <div><i class="noticeMark">${icon("download")}</i><h2>Download</h2><p>Create a compressed copy of the current data.</p>
 <button class="primary" type="submit" id="exportFile">Download backup</button></div>
 <div><i class="noticeMark">${icon("archive")}</i><h2>Restore</h2><p>All VPN sessions will disconnect during restore. Inbound IDs must match. Server domains and public ports stay unchanged.</p>
 <input aria-label="Select backup" id="restoreFile" type="file" accept=".vvp"><button id="importFile" type="submit" disabled>Restore backup</button></div>
 </div><p role="status" id="backupResult"></p></div></section>`;
  privateFields(editor);
  const file = $("restoreFile"),
    save = $("exportFile"),
    load = $("importFile"),
    result = $("backupResult"),
    phrase = $("phrase");
  file.onchange = async () => {
    const selected = file.files[0];
    load.disabled = true;
    phrase.value = "";
    $("legacyPhrase").hidden = true;
    if (!selected) return;
    const legacy = (await selected.slice(0, 9).text()) === "VANESSA01";
    if (file.isConnected && file.files[0] === selected) {
      $("legacyPhrase").hidden = !legacy;
      load.disabled = false;
    }
  };
  editor.onsubmit = async (e) => {
    e.preventDefault();
    const restore = e.submitter === load;
    const source = file.files[0];
    if (restore && (!source || source.size > 8388608))
      return (result.textContent = "Select a .vvp file up to 8 MiB.");
    if (
      restore &&
      !(await decide(
        "Disconnect all VPN users and restore?",
        source.name +
          "\nAll clients will disconnect. Reconnection is paused until the restore finishes. Continue?\n\nThis replaces current users, usage, subscription links and network settings. Download a backup first.",
        "Disconnect and restore",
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
      const response = await operationFetch(
        restore ? "restore" : "backup",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            archive,
            confirmDisconnect: restore,
            phrase: restore ? phrase.value : undefined,
          }),
        },
        restore ? "restore" : "backup",
      );
      if (response.status === 423)
        return (result.textContent = "A deployment is running. Try again after it completes.");
      if (response.status === 507) return (result.textContent = "Free disk space and try again.");
      if (response.status === 409)
        return (result.textContent = "Confirm disconnection before restoring.");
      if (response.status === 503)
        return (result.textContent = "VPN pause was not confirmed. No accounts were replaced.");
      if (!response.ok) throw Error();
      const data = await response.json();
      if (restore) {
        result.textContent =
          "Restored " +
          data.count +
          " users and network settings." +
          (data.ready ? " VPN is ready." : " Check VPN health.");
        file.value = "";
        $("legacyPhrase").hidden = true;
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
        ? "Restore failed. Check the backup file and inbound IDs. Older files require the original passphrase."
        : "Backup failed. Check your session and try again.";
    } finally {
      save.disabled = file.disabled = phrase.disabled = false;
      load.disabled = !file.files.length;
    }
  };
}
