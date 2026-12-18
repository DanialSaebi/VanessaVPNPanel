## VanessaVPNPanel v1.12.0

- New users automatically receive a private subscription with VPN credentials and profile downloads. Copy links, display QR codes, replace links or revoke access directly in Users.
- Existing links keep their permissions. Older links stored only as hashes must be replaced before you can copy them from Users. Changing a VPN password rotates full links.
- The subscriber page includes a QR code and improved controls for showing and copying credentials.
- Administration → Backups downloads a compact, encrypted .vvp file containing users, recorded usage, subscriptions and routing settings. Keep the passphrase safe. Restore replaces these records, requires matching inbound IDs and preserves destination ports, domains, certificates and admin access.
- Updated the user directory, mobile layouts and confirmation dialogs. Login fields load only when signing in.
- Validate newly downloaded Iran routing lists before replacing the bundled files.

### Upgrade

Run vanessa and choose 4 for a full ZIP backup, then 2 to update. Active VPN sessions will disconnect. The compact panel backup excludes Docker images and server certificates.
