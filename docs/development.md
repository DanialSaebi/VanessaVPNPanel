# Development

| Directory | Responsibility |
| --- | --- |
| `panel/domain` | Routing rules, VLESS serialization and validation |
| `panel/application` | Account commands, templates, directory, subscriptions and compact backups |
| `panel/infrastructure` | PostgreSQL repository, migration, OpenVPN and Xray probes, monitoring and live streams |
| `panel/web` | HTML, CSS and JavaScript |
| `shared` | Host and panel contracts for ports, TLS modes, domains, releases and credentials |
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
sh build/lint.sh
npm test
DOMAIN=example.org docker compose config -q
```

Local image build on Linux amd64 in a clean checkout

```sh
sh build/prepare-images.sh
docker build -t "ghcr.io/danialsaebi/vanessavpnpanel/panel:$(cat VERSION)" .
```

## Publish a release

Use Linux with Node.js 24 and Git push access. From `main`, run `npm ci` once, stage the intended files and review the diff. Untracked files are excluded unless staged.

```sh
git add -p
git diff --cached --stat
sh build/release.sh 2.1.1 "Describe the changes"
```

Choose a new version each time. The script runs tests, updates version references, commits the staged changes and pushes the branch and tag together. Stage `RELEASE_NOTES.md` for custom notes or the summary becomes the release description. GitHub Actions builds and tests the images, then publishes the package and release. This does not deploy to a server.
