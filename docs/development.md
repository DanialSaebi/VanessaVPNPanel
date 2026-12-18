# Development

| Directory | Responsibility |
| --- | --- |
| `panel/domain` | Routing rules, VLESS serialization and validation |
| `panel/application` | Account commands, subscriptions and compact backups |
| `panel/infrastructure` | PostgreSQL repository, migration, OpenVPN and Xray probes |
| `panel/web` | HTML, CSS and JavaScript |
| `shared` | Host and panel contracts for ports, domains, releases and credentials |
| `server` | Host installation, systemd request handler, upgrades and recovery |
| `gateway/native` | C++20 supervisor, authentication, accounting and scheduled quota checks |
| `build` | Image preparation, formatting and release checks |
| `tests` | Unit and regression tests |

`panel/main.mjs` wires the account service to its PostgreSQL repository and VPN adapter. The web service never receives the Docker socket. The host worker validates each operation before running Compose.

Run these from the repository root with Node.js 24, clang-format, Prettier 3.9.6 and shfmt 3.14.1 on PATH.

```sh
sh build/format.sh write
sh build/format.sh check
npm ci --ignore-scripts
sh build/prepare-images.sh
npm test
DOMAIN=example.org docker compose config -q
```

Local image build on Linux amd64 in a clean checkout

```sh
sh build/prepare-images.sh
docker build -t "ghcr.io/danialsaebi/vanessavpnpanel/panel:$(cat VERSION)" .
```

For a release, update VERSION, image tags, compatibility scripts and release notes. Push the matching vMAJOR.MINOR.PATCH tag. CI verifies the SQLite import and portable snapshot before publishing.
