// Only these messages and validated numbers may leave the host. Docker output,
// file paths, environment values and credentials stay in the system journal.
const reasons = {
  release:
    "GitHub release verification failed. Check that the selected tag is published and stable.",
  dependencies: "Could not start the host updater.",
  busy: "The installation is locked by another management operation.",
  bootstrap: "Prerequisite checks failed. Check Docker, Compose, Node.js and TUN.",
  image: "Could not download the application image from GHCR.",
  bundle: "Could not extract or verify the release bundle.",
  downgrade: "The selected version requires automatic HTTPS on TCP 80.",
  prepare: "Could not open the installation directory.",
  layout: "Required installation files or database markers are missing.",
  restore: "A VPN restore socket is present. Check whether a restore is running.",
  lockfile: "Could not create the update lock in the data directory.",
  images: "Could not resolve or pull the images listed in Compose.",
  dockerRoot: "Cannot locate the Docker data directory.",
  dbSize: "PostgreSQL could not report the size of the users table.",
  storage: "Could not measure free space for the installation, backup or Docker storage.",
  backup: "Could not copy the installed bundle and settings to the backup directory.",
  staging: "Could not prepare the private preview directory.",
  mapping: "Cannot generate the new port mappings. Check inbound ports and panel access settings.",
  compose: "Docker Compose rejected the generated configuration.",
  validation: "The application image failed validation of the proxy or VPN tools.",
  snapshot: "Could not export the running PostgreSQL database.",
  migration: "A PostgreSQL directory already exists without the migration marker.",
  sqlite: "Could not back up the legacy SQLite database.",
  integrity: "The database snapshot failed the SQLite integrity check.",
  previewFiles: "Could not stage the preview database and configuration.",
  preview: "The isolated database or panel failed to start and become healthy.",
  preflight: "The isolated panel rejected the gateway configuration.",
  gateway: "Could not start the isolated VPN check. Check TUN and NET_ADMIN access.",
  vpnProbe: "The test VPN did not pass its health check within 45 attempts.",
  cleanup: "Could not remove the preview containers or their volumes.",
  settings: "Gateway settings changed during the update. Retry after saving all edits.",
  installFiles: "Could not stage the new release files in the installation directory.",
  switch: "Could not switch releases.",
  replace: "Could not replace the installed files.",
  panel: "The new panel or database did not become healthy.",
  https: "The new gateway proxy failed to start.",
  edgeCheck: "Caddy did not respond to the local configuration check.",
  vpn: "OpenVPN did not become healthy after the switch.",
  manager: "Could not register the systemd management services.",
  menu: "Could not install the vanessa command.",
  status: "The update finished but Compose could not report service status.",
};
const causes = [
  [/no space left on device|ENOSPC/i, "The filesystem ran out of space or inodes."],
  [/disk quota exceeded/i, "The filesystem quota was exceeded."],
  [/read-only file system/i, "The filesystem is read-only."],
  [/address already in use|port is already allocated/i, "A required port is already in use."],
  [/permission denied|operation not permitted/i, "Permission denied."],
  [/cannot connect to the docker daemon/i, "The Docker daemon is unreachable."],
  [/manifest unknown|manifest for .* not found/i, "The registry has no matching image."],
  [/too many requests|toomanyrequests/i, "The registry rate limit was reached."],
  [
    /no such host|could not resolve host|temporary failure in name resolution/i,
    "DNS resolution failed.",
  ],
  [
    /certificate has expired|certificate is not yet valid/i,
    "The TLS certificate is outside its validity period.",
  ],
  [/certificate signed by unknown authority/i, "The certificate issuer is untrusted."],
  [/connection refused/i, "The connection was refused."],
  [/context deadline exceeded|timed out|i\/o timeout/i, "The operation timed out."],
  [/connection reset by peer/i, "The remote connection was reset."],
  [/unhealthy/i, "A container failed its health check."],
];

const roles = { install: "installation", backup: "backup", preview: "preview", docker: "Docker" };
export function diskFailure(line) {
  const match = /^space:([a-z,]{1,48}):(\d{1,12}):(\d{1,12})$/.exec(line);
  if (!match) return;
  const names = match[1].split(",");
  if (!names.every((name) => Object.hasOwn(roles, name))) return;
  return (
    "Insufficient space for " +
    names.map((name) => roles[name]).join(" + ") +
    ". Need about " +
    match[2] +
    " MiB, available " +
    match[3] +
    " MiB."
  );
}

export function updateDiagnostic() {
  let check = "release",
    cause,
    disk,
    rollback = false;
  return {
    marker(line) {
      if (line === "rollback") rollback = true;
      if (rollback) return;
      if (line.startsWith("space:")) disk = diskFailure(line);
      const key = line.replace(/^check:/, "");
      if (Object.hasOwn(reasons, key)) {
        check = key;
        cause = undefined;
      }
    },
    stderr(line) {
      if (!rollback && !cause) cause = causes.find(([pattern]) => pattern.test(line))?.[1];
    },
    failure(code) {
      if (disk) return disk;
      const hint =
        check === "release"
          ? {
              6: "DNS resolution failed.",
              7: "Could not connect to GitHub.",
              22: "GitHub returned an HTTP error.",
              28: "The GitHub request timed out.",
              60: "TLS verification failed.",
            }[code]
          : cause;
      const exit = Number.isInteger(code) && code > 0 ? " (exit " + code + ")" : "";
      return reasons[check] + (hint ? " " + hint : "") + exit;
    },
  };
}
