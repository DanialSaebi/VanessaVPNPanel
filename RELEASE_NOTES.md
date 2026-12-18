## VanessaVPNPanel v1.10.0

Compose installations now support the host command `vanessa` and web updates on systemd. The panel only uses the dedicated update socket.

Run once in the root-owned Compose directory with the official docker-compose.yml and .env. This also upgrades standalone v1.9.0 deployments. Existing VPN sessions may disconnect during the upgrade.

```sh
docker run --rm ghcr.io/danialsaebi/vanessavpnpanel/panel:1.10.0 cat /bundle/connect.sh | sh
```
