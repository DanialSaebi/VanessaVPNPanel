<p align="center"><img src="docs/logo.svg" width="92" height="92" alt="VanessaVPNPanel"></p>

# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Server installation

Use Ubuntu 26.04 LTS or Debian 13 on x86_64 with systemd, TUN and root or sudo access. We recommend separate DNS records pointing to the server, for example `panel.example.org` for the panel and `vpn.example.org` for OpenVPN. Use DNS only for the VPN record.

Allow the selected public panel port (default 9443) and VPN TCP port (default 8443). Keep the proxy backend private.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/menu.sh | sh
```

Choose **1** and choose the access mode and enter both hosts, ports and panel path. The script installs dependencies, extracts Compose from the application image, starts the services and registers `vanessa` and web updates. No Git or local build is required. If curl is missing, run `sudo apt-get update && sudo apt-get install -y curl ca-certificates` first. Omit sudo as root.

Sign in as `admin` with the temporary password printed in the terminal. If you skip VLESS, traffic stays blocked until you configure the default outbound.

## Panel access and SSL

Choose a mode during installation or in **Administration → SSL Manager**. All five work without DNS challenges.

| Mode | Setup |
| --- | --- |
| Automatic HTTPS | The wizard detects available TCP ports 80 and 443. Forward at least one directly from the internet. Caddy obtains and renews the certificate. |
| External reverse proxy | Configure HTTPS on Nginx, Caddy or Traefik on the same host first. Forward the original Host header to `127.0.0.1:8080` with buffering disabled. The wizard and panel provide examples. |
| Existing Certbot certificate | Import `fullchain.pem` and `privkey.pem` from `/etc/letsencrypt/live/<domain>/`. Keep Certbot renewal running on the host. A timer checks for replacements every 15 minutes. |
| Custom PEM certificate | Provide the full chain and unencrypted private key by local path in the wizard or upload over HTTPS or loopback. Replace them before expiry. |
| HTTP only | No domain or certificate required. Use a private tunnel to the default `http://127.0.0.1:8080`. Public binding requires explicit confirmation and transmits passwords and subscription links in clear text. |

A free local port can still be blocked by a firewall. Port 8080 cannot replace a public validation port. After upgrading from 2.1, choose **Detect ports & apply** to check 80 and 443 again. Note the new address before confirming. The panel restarts and attempts to restore its previous settings if verification fails.

For direct HTTPS, SSL Manager shows issuer, trust and expiry. **Reload certificate** reloads the current files. Keep DNS, certificate coverage and proxy routes for previous subscription hostnames. Share updated links when changing the protocol or public port.

## Management and monitoring

- **Users** supports search, status filters, sorting and pages of 25, 50 or 100. Click a username for details and session counts. Select up to 100 accounts to extend time, add data, reset usage, disconnect, suspend or delete. Extensions and top-ups require the corresponding limit. Suspension removes inbound memberships.
- **Templates** saves quota, days from first connection and inbounds for new accounts. Transfer templates using the full ZIP backup.
- **Monitoring** shows service status, CPU, memory, disk and up to 180 recent VPN traffic samples. **Activity logs** retains up to 200 administrator events.
- Use **Ctrl+K** to switch pages. Choose light, dark or system appearance. Five-second live updates pause in hidden tabs.

## Server menu

Run `vanessa` to open the menu. Cancelling an operation returns to the menu.

| Option | Action |
| --- | --- |
| 1 · Install | Install dependencies and open the setup wizard. |
| 2 · Update | Back up the database and settings, then update the panel while keeping accounts, usage and certificates. |
| 3 · Uninstall | Remove the panel and its data. Backups are kept unless you confirm their deletion. Docker stays installed. |
| 4 · Backup | Save a full ZIP beside the installation directory and print its path. |
| 5 · Restore | Select a ZIP by number or enter its absolute path. Type `RESTORE` to confirm. |
| 6 · Restart | Confirm to restart the selected services. Restarting OpenVPN disconnects VPN sessions. |
| 7 · Live logs | Show the last 50 lines per selected service and follow new entries. Press Ctrl+C to return. |
| 8 · Reset admin | Set a new administrator username and password from the server terminal. |
| 9 · Select version | Install a specific release on a fresh server or switch an existing panel to that version. |
| 0 · Exit | Close the menu. |

## Updates and migration

Before upgrading, run `vanessa` and choose **4** for a full ZIP. Store it privately. Choose **2** or **System → Updates** to upgrade. The installer tests a copy of the database, panel and VPN before switching. A failed preflight leaves the running services alone. The final switch can interrupt connections briefly. If startup fails, the installer tries to restore the previous release.

Updates estimate space for the backup, installation and Docker storage, then check again using the actual snapshot size. The preview runs from the installation or backup filesystem. A small `/tmp` is supported. **System → Updates** shows the failed step, available diagnostics and rollback outcome for updates started from 2.2.1 or later.

Version 2 imports existing SQLite accounts into PostgreSQL 18 Alpine when needed. The version selector supports 2.0.0 and later. Versions before 2.2 require automatic HTTPS on TCP 80. To return to 1.x, restore a trusted full ZIP from before the upgrade with **5**.

If you previously ran the official 1.9 or 1.10 Compose file without the menu, run this once from the dedicated root-owned installation directory. Running `docker compose up -d` alone does not register host tools.

```sh
docker run --rm ghcr.io/danialsaebi/vanessavpnpanel/panel:2.2.1 cat /bundle/connect.sh | sh
```

## Panel settings

- **Settings** in automatic mode lets you change the panel hostname and VPN address independently. Configure DNS first. The host service reverts the change if the new certificate fails validation. Keep old panel DNS records pointing here for previous subscription URLs.
- **OpenVPN** uses the profile address as a default. Users may edit `remote` to another hostname or IP reaching the same server and port. Old profiles keep working while their endpoint remains reachable.
- **Inbounds** supports one to eight independent TCP ports. Open each port in the firewall. Editing a port retains memberships. Remove dependent rules and templates before deleting an inbound.
- **Outbounds** converts VLESS links and individual Xray outbound JSON. Manual tests report exit IP, estimated country and HTTPS round-trip time to Cloudflare. The speed test downloads 5 MB and uploads 1 MB. Cloudflare sees the exit IP.
- **Routing table** uses the first match. Place specific rules above All traffic. Iran lists are bundled.
- **Users** creates a private link for each new account. Copy it from the row or open its QR code to replace or revoke it. The default link includes VPN credentials and profile downloads. Share it only with the account owner. Changing the password replaces full links. Older links remain valid but must be replaced to copy them again from Users.
- **Security** requires the current admin password and two matching entries of the new password.
- **Server activity** shows live steps, timestamps and failures during updates, network changes, connection tests and backups. Reopen **Updates** after signing in to see the last installation log.
- **Backups** downloads a compressed, unencrypted `.vvp` file with accounts, recorded usage, subscriptions and network settings. The file contains secrets. Store it privately. Only legacy encrypted backups require their original passphrase. Restore replaces these records, including previous link permissions. Inbound IDs must match. After confirmation and validation, the gateway disconnects clients and blocks reconnections until the restore finishes. Public ports, hostnames, admin credentials and certificates stay on the destination server. Use the full CLI backup for disaster recovery.

## Deployment and development

One application image runs the panel, HTTPS and VPN services. The official PostgreSQL image uses a private Unix socket without a published port. The [release archive](https://github.com/DanialSaebi/VanessaVPNPanel/releases/latest) `vanessa-amd64.tar.gz` contains both images. Keep `data`, `tls`, `postgres` and `.env` private.

[Project structure and formatting](docs/development.md)
