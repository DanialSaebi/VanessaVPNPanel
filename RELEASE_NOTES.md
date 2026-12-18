## VanessaVPNPanel v1.11.1

- Full ZIP backups now select the running panel image even when Compose also returns the database dependency.
- One guided install, one application image for the panel, OpenVPN and HTTPS, plus PostgreSQL 18 Alpine.
- Change the panel hostname and VPN host or IP independently. Previous panel hostnames continue serving subscriptions while DNS points here. Start with one inbound and manage up to eight independent TCP ports.
- Convert VLESS links and Xray outbound JSON, inspect exit IP and country, and measure HTTPS latency and throughput.
- Copy credentials on full subscriptions and see remaining time. Improved menu navigation and Add user hover.
- The offline archive includes both images.

Before upgrading, make a full ZIP with vanessa option 4. Update with option 2. VPN sessions disconnect during migration. The updater imports SQLite into PostgreSQL and keeps the original database. Restore a pre-upgrade ZIP to return to a SQLite release.
