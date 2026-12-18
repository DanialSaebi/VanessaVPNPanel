<p align="center"><img src="docs/logo.svg" width="92" height="92" alt="VanessaVPNPanel"></p>

# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Docker Compose

Use an x86_64 server with TUN and Docker Compose v2. Point your domain at the server and open TCP 80, 9443 and 8443–8450. Run as root in a dedicated empty directory. If you already uploaded [docker-compose.yml](docker-compose.yml), start at the domain line.

```sh
mkdir -p /opt/VanessaVPNPanel && cd /opt/VanessaVPNPanel
docker run --rm ghcr.io/danialsaebi/vanessavpnpanel/panel:1.10.0 cat /bundle/docker-compose.yml > docker-compose.yml
printf 'DOMAIN=vpn.example.org\n' > .env
docker compose run --rm --no-deps -T panel cat /bundle/connect.sh | sh
docker compose exec -T panel cat /data/initial
```

Replace `vpn.example.org` with your domain. Sign in at `https://vpn.example.org:9443` as `admin` with the temporary password from the last command. Retry that command after a few seconds if needed.

The `connect.sh` line starts the stack, installs `vanessa` on the host and enables **Administration → Updates** on systemd servers. The panel only gets a dedicated update socket. If you already ran `docker compose up -d`, run just the `connect.sh` line once in the same directory. You can also copy it from Updates.

### Connect an existing v1.9.0 Compose installation

Run only this command from the existing directory. Keep `.env`, `data` and `tls` intact. VPN sessions briefly disconnect during the upgrade.

```sh
docker run --rm ghcr.io/danialsaebi/vanessavpnpanel/panel:1.10.0 cat /bundle/connect.sh | sh
```

Use the official Compose file in a dedicated root-owned directory with protected parent directories. Register one stack per host. Custom paths support v1.10.0 onward. Without systemd, update with option **2** in `vanessa`.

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
| 4 · Backup | Save a full ZIP beside the installation directory and print its path. |
| 5 · Restore | Select a ZIP by number or enter its absolute path. Type `RESTORE` to confirm. |
| 6 · Restart | Confirm to restart the selected services. Restarting OpenVPN disconnects VPN sessions. |
| 7 · Live logs | Show the last 50 lines per selected service and follow new entries. Press Ctrl+C to return. |
| 8 · Reset admin | Set a new administrator username and password from the server terminal. |
| 9 · Select version | Install a specific release on a fresh server or switch an existing panel to that version. |
| 0 · Exit | Close the menu. |

**Admin reset** requires root or sudo access to the server. Choose **8**, type `RESET`, enter a new username (Enter selects `admin`) and type the new password twice. Use 1–32 letters, digits, dots, underscores or hyphens for the username and 14–128 characters for the password. Input is hidden for passwords. Only the panel restarts. All admin sessions end and VPN accounts stay unchanged.

### Versions and updates

For older managed installations, run the online menu above once and choose **2** to migrate `compose.yaml`. Select releases from 1.9.0 onward with **9** or **Administration → Updates** on managed systemd hosts. Take a full backup before downgrading.

Only two application images are pulled. They include Xray, the HTTPS proxy, management tools and Iranian routing lists. A fresh server still needs system prerequisites. Certificate issuance and release checks use the network.

For offline image transfer, copy both `*-amd64.tar.gz` files, the Compose file, `SHA256SUMS` and `VERSION` from the [same release](https://github.com/DanialSaebi/VanessaVPNPanel/releases) into an empty directory. Run these commands, then continue with the domain setting above.

```sh
sha256sum -c SHA256SUMS
docker load -i panel-amd64.tar.gz
docker load -i vpn-amd64.tar.gz
```

### First installation

We recommend **Ubuntu 26.04 LTS** or **Debian 13** on x86_64 with TUN enabled. Point your domain to the server and open TCP 80, the panel port and eight consecutive VPN ports.

Choose **1**. Sign in as `admin` with the temporary password printed in the terminal. If you skip VLESS, the default route stays blocked until you configure an outbound.

### Backup and restore

Option **4** includes accounts, usage, settings, certificates, application files and Docker images. Store a private copy off the server. The ZIP is unencrypted.

To migrate, copy the ZIP to `/opt` on the new server and choose **5**. Restore only trusted exports because the archive contains executable code. Restore checks the ZIP and database and creates a full backup before replacing an existing panel. The smaller automatic update backups are separate from these ZIPs. Updates and restores briefly interrupt VPN connections.

## Routing

Edit **Domain groups**. In **Routing table**, select a group under **Match**, choose its outbound and save. Put specific rules above **All traffic**.

VLESS imports include TCP/RAW, WebSocket, gRPC, HTTPUpgrade, XHTTP, mKCP and Hysteria 2. Xray checks transport compatibility with TLS, REALITY and Vision. Save routing again after updating to apply the bundled Iran lists to existing rules.

Keep subscription links private. They expose VPN credentials.
