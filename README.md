<p align="center"><img src="docs/logo.svg" width="92" height="92" alt="VanessaVPNPanel"></p>

# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Server menu

After installation, run this from any directory to open the menu.

```sh
vanessa
```

The menu shows the configured panel URL and Docker container states for the panel, OpenVPN and HTTPS proxy. Press Enter to refresh. Choose one service or all three for restart and live logs.

For a new server or an older installation, open the menu with the command below. Choose **1** to install or **2** to update. Both register `vanessa` in `/usr/local/bin`. Restore also registers it. Uninstall removes it. An existing unrelated command at that path is left untouched.

The menu uses `sudo` automatically for non-root accounts. If you have no sudo access, log in as root.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/menu.sh | sh
```

If curl is missing, run `sudo apt-get update && sudo apt-get install -y curl ca-certificates` first. Omit `sudo` as root.

| Option | Action |
| --- | --- |
| 1 · Install | Install dependencies and open the setup wizard. |
| 2 · Update | Back up the database and settings, then update the panel while keeping accounts, usage and certificates. |
| 3 · Uninstall | Remove the panel and its data. Backups are kept unless you confirm their deletion. Docker stays installed. |
| 4 · Backup | Save a full ZIP in `/opt` and print its path. |
| 5 · Restore | Select a ZIP by number or enter its absolute path. Type `RESTORE` to confirm. |
| 6 · Restart | Confirm to restart the selected services. Restarting OpenVPN disconnects VPN sessions. |
| 7 · Live logs | Show the last 50 lines per selected service and follow new entries. Press Ctrl+C to return. |
| 8 · Reset admin | Set a new administrator username and password from the server terminal. |
| 9 · Select version | Install a specific release on a fresh server or switch an existing panel to that version. |
| 0 · Exit | Close the menu. |

**Admin reset** requires root or sudo access to the server. Choose **8**, type `RESET`, enter a new username (Enter selects `admin`) and type the new password twice. Use 1–32 letters, digits, dots, underscores or hyphens for the username and 14–128 characters for the password. Input is hidden for passwords. Only the panel restarts. All admin sessions end and VPN accounts stay unchanged.

### Update from the panel

For versions before 1.8.0, run `vanessa` and choose **2** once. Open **Administration → Updates** to see the installed version, latest stable release and last installation result. Choose a version and confirm installation. The panel and VPN restart. Sign back in after the restart.

Web installation uses a systemd socket on the host at the default installation path. The panel has no Docker socket access. Without systemd, use the terminal. Check errors with `sudo journalctl -u 'vanessa-update@*' -n 50`.

### Select a version

Use **9** in the menu or pass `--version` to the appropriate script. Replace `1.8.0` with a [published version](https://github.com/DanialSaebi/VanessaVPNPanel/releases). Before downgrading, create a full backup with **4**. Older versions can lack the Updates page or support for newer settings.

Fresh server

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/get.sh | sh -s -- --version 1.8.2
```

Existing panel

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/up.sh | sh -s -- --version 1.8.2
```

### Prebuilt images

Linux amd64 deployments try the GitHub Container Registry images `ghcr.io/danialsaebi/vanessavpnpanel/panel` and `ghcr.io/danialsaebi/vanessavpnpanel/vpn` using the version number as the tag. If registry access fails, the installer tries the release archives, verifies SHA-256 and falls back to local builds. Configuration and certificates remain on the host.

### Releases

Installation and update use the [latest stable GitHub release](https://github.com/DanialSaebi/VanessaVPNPanel/releases/latest). The menu compares its version with the local `VERSION` file. Press Enter to check again. If GitHub is unreachable, the menu stays usable. On older installations showing a commit ID or `unknown`, choose **2** once, then reopen `vanessa`.

Versions follow `MAJOR.MINOR.PATCH`. Breaking changes increment the major number, compatible features increment the minor number, and fixes increment the patch number.

To publish a release, update `VERSION`, the panel and VPN image tags in `compose.yaml`, and `RELEASE_NOTES.md`. Commit and push the matching tag (for example, `v1.8.0`). GitHub Actions validates the version, runs the tests and publishes the release.

### First installation

We recommend **Ubuntu 26.04 LTS** or **Debian 13** on x86_64 with TUN enabled. Point your domain to the server and open TCP 80, the panel port and eight consecutive VPN ports.

Choose **1**. Sign in as `admin` with the temporary password printed in the terminal. If you skip VLESS, the default route stays blocked until you configure an outbound.

### Backup and restore

The menu manages `/opt/VanessaVPNPanel`. Option **4** includes accounts, usage, settings, certificates, application files and Docker images. Store a private copy off the server. The ZIP is unencrypted.

To migrate, copy the ZIP to `/opt` on the new server and choose **5**. Restore only trusted exports because the archive contains executable code. Restore checks the ZIP and database and creates a full backup before replacing an existing panel. The smaller automatic update backups are separate from these ZIPs. Updates and restores briefly interrupt VPN connections.

## Routing

Edit **Domain groups**. In **Routing table**, select a group under **Match**, choose its outbound and save. Put specific rules above **All traffic**.

To download or refresh the Iranian IP and domain lists, run the command below as root. Both downloads are validated before replacing the existing lists. Save the routing configuration again to apply changes to active rules.

```sh
sh /opt/VanessaVPNPanel/update-iran.sh
```

## Rebuild and logs

```sh
cd /opt/VanessaVPNPanel
VANESSA_BUILD_LOCAL=1 sh build.sh && docker compose up -d --no-build --pull never
docker compose logs -f --tail 50
```

Builds retry Docker Hub, ArvanCloud, Liara and Docker.ir. Set `VANESSA_REGISTRIES` to a space-separated list to override the order.

Keep `.env`, `data` and `tls` private. Full subscription links reveal the VPN password.
