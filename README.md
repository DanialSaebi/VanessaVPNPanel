# VanessaVPN

An English-language admin panel for an OpenVPN gateway with multiple VLESS outbounds. The dashboard refreshes every five seconds while the tab is visible. The interface uses inline SVG and system fonts and makes no requests to external asset providers.

![VanessaVPN dashboard with sample accounts](docs/dashboard.png)

## Manage access

- Add users, set traffic quotas, reset recorded usage and disconnect sessions.
- Set expiry to a number of days from the first connection, a fixed Jalali date in Tehran time, or unlimited access.
- Download the shared `VanessaVPN.ovpn` only for trusted users. Everyone receives the same private key and client certificate and signs in with individual credentials. Disable access by deleting the account or changing its password. Existing CA-signed client profiles work until expiry. The VPN CA is issued for 20 years and server and shared client certificates for 12 years. Redistribute profiles before their embedded certificates expire.
- Use the sidebar to switch pages. On smaller screens, open the menu at the top left. Each page has a bookmarkable URL. Change the admin password in **Security** and the dashboard address in **Panel path**.

## Routing and subscriptions

- Open **Outbounds** to add named VLESS TCP/TLS links. The first entry, `default`, handles unmatched traffic. Store real links only in the private panel.
- Open **Inbounds** to enable listeners on TCP ports 8443–8450. Allow the chosen ports in the host firewall. Existing accounts start on 8443. Select one or more memberships under **Edit user**. Clearing all suspends access. Download a profile for each enabled port. Quotas aggregate sessions across ports.
- In **Routing table**, add rules in priority order. Select an inbound or all inbounds, then a destination and outbound. The first match wins. Domain entries include subdomains and depend on visible hostnames in HTTP, TLS or QUIC. Encrypted hostnames may require IP rules. Use separate Iranian sites and Iranian IP rules to cover both.
- Run `sh update-iran.sh` from the host with curl and Python 3 to install or refresh [Iran Hosted Domains](https://github.com/bootmortis/iran-hosted-domains) and [IPdeny IPv4 ranges](https://www.ipdeny.com/ipblocks/data/aggregated/ir-aggregated.zone). Save routing again to apply updates. Lists are snapshots and may be incomplete.
- In **DNS**, select resolver IPs and optionally route TCP/UDP port 53 before all other rules. Encrypted DNS follows the regular table. Use **Settings** to set a download filename without the extension. Changing DNS addresses or listener ports reconnects users.
- Use **Subscriptions** or select **Subscription link** in a user row to create or revoke a private account status page. Anyone with the URL can view that account's usage and expiry. Creating a replacement invalidates the old URL. The server stores only a hash of the token. Existing links remain status-only. When creating a new link, **Include VPN password and OpenVPN downloads** gives anyone with the link access to the account credentials and profiles for assigned ports. Revoke a leaked link and change the VPN password. Password edits invalidate full-access links.
- New and updated VPN passwords are also encrypted with a Fernet key at `data/subscription.key`. Keep that key private and back it up with the database. Older password hashes cannot be reversed. Re-enter the password in **Edit user** before issuing a full link. Suspended, expired or over-quota accounts cannot fetch credentials or profiles.
- Keep the data and TLS directories, transfer archives, private keys, and environment files outside Git. Test policy changes with `python3 -m unittest`.

## Read gateway logs

Run these commands from the installed gateway directory with Python 3.9+ and Tehran timezone data.

```sh
python3 logs.py                 # Recent events across services
python3 logs.py -f              # Follow live events
python3 logs.py --errors -f     # Warnings and errors only
python3 logs.py -n 500 openvpn  # VPN and Xray, last 500 raw lines
```

The summary shows Tehran time, service, level and a short description. It filters routine traffic and groups consecutive identical warnings or errors within a second. It reads Docker's existing log buffer and creates no separate log file. Unknown messages may be omitted. For troubleshooting, use `docker compose logs --tail 100` privately. Raw service logs may contain client IPs, domains and request paths.

## Update an existing 1.3 gateway

Run `sh update-panel.sh /opt/openvpn-chain` from a separate checkout on the host. This builds the panel, backs up the old panel files and user database under the current user's home directory, then recreates only the panel. Keep backups private. The host needs Python 3 and Docker Compose. Review local changes to the Compose file before updating.

Sidebar URLs use paths relative to the configured panel prefix, including `/users`, `/routing`, `/subscriptions` and `/settings`. The filename setting applies to admin and subscriber downloads without restarting the proxy.

## Deployment scope

This repository contains the application source. A fresh clone alone cannot start the gateway. The current deployment expects an initialized data directory and an Xray executable. The private transfer archive includes these files and the Docker images.

Use a Linux x86-64 host with Docker Engine, Compose v2, TUN and TPROXY support. Allow inbound TCP traffic on ports 80 (certificate validation), 8443 (OpenVPN) and 9443 (admin HTTPS).

## Move an existing installation

1. Run `sh export.sh` in the running deployment directory. Avoid changing settings during export.
2. Transfer the ZIP from the parent directory securely. It contains credentials, private keys, the user database and outbound configuration. Never publish it or commit it to Git.
3. Extract the archive into a private directory on the destination. Point DNS to the new host. If the hostname changes, update `DOMAIN` in `.env`.
4. Run `sh start.sh`. Caddy obtains and renews the HTTPS certificate using port 80. The admin panel uses HTTPS on port 9443 and retains its configured path.
5. Verify the destination and keep only one instance active. The databases are independent. If the hostname changed, download a new client profile.

After the images have loaded successfully, you can remove `images.tar`.
