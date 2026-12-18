# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Install

Run as root on a fresh Debian 12/13 or Ubuntu 22.04/24.04 x86_64 server with TUN enabled. Point your domain to the server and open TCP 80, the panel port and eight consecutive VPN ports.

```sh
apt-get -o Acquire::Retries=3 update && DEBIAN_FRONTEND=noninteractive apt-get -o Acquire::Retries=3 install -y git ca-certificates && git clone --depth 1 https://github.com/DanialSaebi/VanessaVPNPanel.git /opt/VanessaVPNPanel && sh /opt/VanessaVPNPanel/install.sh
```

This installs Git, Python, curl, Docker Engine and Compose as needed, then opens the terminal wizard. To resume before installation, run `sh /opt/VanessaVPNPanel/install.sh`.

Sign in as `admin` with the temporary password printed in the terminal to finish setup.

You can skip VLESS. The default route stays blocked until you configure an outbound.

## Routing

Edit **Domain groups**. In **Routing table**, select a group under **Match**, choose its outbound and save. Put specific rules above **All traffic**.

## Update

The updater backs up settings and the database. VPN connections briefly disconnect.

```sh
src=$(mktemp -d)
git clone --depth 1 https://github.com/DanialSaebi/VanessaVPNPanel.git "$src" &&
sh "$src/update.sh" /opt/VanessaVPNPanel
```

## Rebuild and logs

```sh
cd /opt/VanessaVPNPanel
sh build.sh && docker compose up -d --no-build --pull never
docker compose logs -f --tail 50
```

Builds retry Docker Hub, ArvanCloud, Liara and Docker.ir. Set `VANESSA_REGISTRIES` to a space-separated list to override the order.

Keep `.env`, `data` and `tls` private. Full subscription links reveal the VPN password.
