## VanessaVPNPanel v1.12.1

Docker Compose now names the PostgreSQL container `VanessaVPNPanel-database`. The service name (`database`), PostgreSQL version and storage path (`./postgres`) stay unchanged.

Run `vanessa` and choose option 4 for a full backup, then option 2 to update. Compose recreates the database container and reuses the existing data. The update briefly disconnects active VPN sessions.
