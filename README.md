# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Install

We recommend **Ubuntu 26.04 LTS** or **Debian 13** on x86_64 with TUN enabled. Point your domain to the server and open TCP 80, the panel port and eight consecutive VPN ports.

Run as root in an interactive terminal on a fresh server.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/get.sh | sh
```

If curl is missing, run `apt-get update && apt-get install -y curl ca-certificates` first.

The script installs Git, clones the project into `/opt/VanessaVPNPanel`, prepares Python, Docker Engine, Compose and Buildx, then opens the terminal wizard. To resume an interrupted setup, run `sh /opt/VanessaVPNPanel/install.sh`.

Sign in as `admin` with the temporary password printed in the terminal to finish setup.

You can skip VLESS. The default route stays blocked until you configure an outbound.

## Routing

Edit **Domain groups**. In **Routing table**, select a group under **Match**, choose its outbound and save. Put specific rules above **All traffic**.

## Update

Run as root for an existing installation in `/opt/VanessaVPNPanel`.

```sh
curl -fsSL https://raw.githubusercontent.com/DanialSaebi/VanessaVPNPanel/main/up.sh | sh
```

The updater preserves users, usage, settings and certificates. It prints the backup directory for the database and settings before replacing application files. VPN connections briefly disconnect when containers restart.

## Rebuild and logs

```sh
cd /opt/VanessaVPNPanel
sh build.sh && docker compose up -d --no-build --pull never
docker compose logs -f --tail 50
```

Builds retry Docker Hub, ArvanCloud, Liara and Docker.ir. Set `VANESSA_REGISTRIES` to a space-separated list to override the order.

Keep `.env`, `data` and `tls` private. Full subscription links reveal the VPN password.
