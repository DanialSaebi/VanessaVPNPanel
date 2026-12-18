# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Install

We recommend **Ubuntu 26.04 LTS** or **Debian 13** on x86_64 with TUN enabled. Point your domain to the server and open TCP 80, the panel port and eight consecutive VPN ports.

Run these commands in an interactive terminal. Install, update and uninstall use `sudo` automatically for non-root accounts. Without sudo access, log in as root.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/refs/heads/main/get.sh | sh
```

If curl is missing, run `sudo apt-get update && sudo apt-get install -y curl ca-certificates` first. Omit `sudo` as root.

The script installs Git, clones the project into `/opt/VanessaVPNPanel`, prepares Python, Docker Engine, Compose and Buildx, then opens the terminal wizard. To resume an interrupted setup, run `sh /opt/VanessaVPNPanel/install.sh`.

Sign in as `admin` with the temporary password printed in the terminal to finish setup.

You can skip VLESS. The default route stays blocked until you configure an outbound.

## Routing

Edit **Domain groups**. In **Routing table**, select a group under **Match**, choose its outbound and save. Put specific rules above **All traffic**.

## Update

For an existing installation in `/opt/VanessaVPNPanel`.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/refs/heads/main/up.sh | sh
```

The updater preserves users, usage, settings and certificates. It prints the backup directory for the database and settings before replacing application files. VPN connections briefly disconnect when containers restart.

## Uninstall

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/remove.sh | sh
```

This removes the panel containers, network, dedicated images and `/opt/VanessaVPNPanel`, including users, settings and certificates. Docker stays installed.

The script lists recognized update backups in root’s home and panel ZIP exports in `/opt`. Press Enter to keep them or type `y` to delete them. Confirm removal at the final prompt. No new backup is created.

## Rebuild and logs

```sh
cd /opt/VanessaVPNPanel
sh build.sh && docker compose up -d --no-build --pull never
docker compose logs -f --tail 50
```

Builds retry Docker Hub, ArvanCloud, Liara and Docker.ir. Set `VANESSA_REGISTRIES` to a space-separated list to override the order.

Keep `.env`, `data` and `tls` private. Full subscription links reveal the VPN password.
