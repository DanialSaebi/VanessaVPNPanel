## VanessaVPNPanel 2.2.3

- Upgrade directly from 2.1.1 on servers with a small `/tmp`. The update preview uses the installation or backup filesystem.
- Estimate space per filesystem, including Docker storage, and check again after measuring the database snapshot.
- Check the packaged disk planner from the installation root so the release test detects the migrated PostgreSQL database.
- Move the preview only when the installation volume is short and the backup volume has enough room. Report the backup requirement separately when only the backup is short.
- Show the failed update step, recognized cause, disk requirements and rollback outcome in live progress and the installation log. Raw command output stays in the server journal.

The disk fix applies when installing 2.2.3. Detailed diagnostics apply to updates started with the new panel and host manager.
