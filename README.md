# VanessaVPNPanel

[فارسی](README.fa.md)

An OpenVPN panel with user quotas, subscriptions and Xray routing.

## Install

Use a Linux x86_64 server with Docker Compose v2, Git and TUN. Point your domain to the server and open TCP 80, the panel port and eight consecutive VPN ports. Run as root.

```sh
git clone https://github.com/DanialSaebi/VanessaVPNPanel.git /opt/VanessaVPNPanel
cd /opt/VanessaVPNPanel
sh install.sh
```

The installer checks Python and curl and installs missing packages on supported systems. Sign in as `admin` with the temporary password printed in the terminal.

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
