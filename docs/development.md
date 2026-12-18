# Development

| Directory | Responsibility |
| --- | --- |
| `panel/domain` | Routing rules, VLESS serialization and validation |
| `panel/application` | Account commands, quota enforcement and setup validation |
| `panel/infrastructure` | PostgreSQL repository, migration, OpenVPN and Xray probes |
| `panel/web` | HTTP endpoints, HTML, CSS and JavaScript |
| `shared` | Host and panel contracts for ports, domains, releases and credentials |
| `server` | Host installation, systemd worker, upgrades and recovery |
| `gateway` | OpenVPN hooks, HTTPS proxy and service logging |
| `build` | Image preparation, formatting and release checks |
| `tests` | Unit and regression tests |

`panel/__main__.py` wires the account service to its PostgreSQL repository and VPN adapter. The web service never receives the Docker socket. The host worker validates each operation before running Compose.

Run these from the repository root with Ruff 0.17.8, Prettier 3.9.6 and shfmt 3.14.1 on PATH.

```sh
sh build/format.sh write
sh build/format.sh check
python3 -m unittest -q
DOMAIN=example.org docker compose config -q
```

Local image build on Linux amd64 in a clean checkout

```sh
python3 build/prepare_images.py
docker build -t "ghcr.io/danialsaebi/vanessavpnpanel/panel:$(cat VERSION)" .
```

For a release, update VERSION, image tags, compatibility scripts and release notes. Push the matching vMAJOR.MINOR.PATCH tag. CI verifies the SQLite import and portable snapshot before publishing.
