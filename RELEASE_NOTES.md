## VanessaVPNPanel 2.0.0

- The HTML and JavaScript panel now runs on Node.js 24 with pooled PostgreSQL connections. The application no longer requires Python.
- A C++ supervisor manages OpenVPN and Xray. Native hooks handle authentication and accounting. A C++ worker checks active sessions for expired time and quota limits.
- Changing the administrator password requires the current password and two matching copies of the new password.
- New compact backups are compressed and **unencrypted**. Keep them private. Existing encrypted backups still require their passphrase.
- Updates run a separate database, panel and VPN check before switching. A failed switch triggers an automatic rollback attempt. Active connections may briefly disconnect during replacement.

Before upgrading, use `vanessa` option 4 to save a private full ZIP, then choose 2. The version selector starts at 2.0.0. Keep the original ZIP to recover a 1.x installation.
