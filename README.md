# VanessaVPN

An English-language admin panel for an OpenVPN gateway with a VLESS outbound. The dashboard refreshes every four seconds while the tab is visible. The interface uses inline SVG and system fonts and makes no requests to external asset providers.

![VanessaVPN dashboard with sample accounts](docs/dashboard.png)

## Manage access

- Add users, set traffic quotas, reset recorded usage and disconnect sessions.
- Set expiry to a number of days from the first connection, a fixed Jalali date in Tehran time, or unlimited access.
- Download the shared `VanessaVPN.ovpn` only for trusted users. Everyone receives the same private key and client certificate and signs in with individual credentials. Disable access by deleting the account or changing its password. Existing CA-signed client profiles work until expiry. The VPN CA is issued for 20 years and server and shared client certificates for 12 years. Redistribute profiles before their embedded certificates expire.
- Configure VLESS over TCP with TLS, DNS servers, the admin password and the panel path in **Settings**.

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
# VanessaVPNPanel
