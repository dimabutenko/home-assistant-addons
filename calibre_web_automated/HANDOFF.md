# Calibre-Web Automated add-on: handoff

## State (2026-12-28)
5.0.0 is pushed (`7a44a13`), built, installed and running on Home Assistant; settings migrated. Auto-update of the
add-on is off. Waiting for the user's checks. Ticket: Vikunja 358 (90 %, not closed).

## Done
The user approved the design and migration steps; implemented: upstream supervisor (no s6, no cont-init), config in
`addon_config` (mounted at `/config`), library and ingest under `/media/calibre-automated` through `CWA_*_DIR`, CWA
bound to 127.0.0.1, own entrypoint that starts nginx, no `SYS_ADMIN`, AppArmor on, `backup: cold`,
`ingress_stream`, icons resized. Migration steps for the user: `DOCS.md`, "Upgrading from 4.0.8.x".

## Verified on Home Assistant
Healthy; library found (76 books); 3 users; `/opds` on 18084 answers 401 (also with a forged user header), other
paths 404; ingress page 200 with prefixed links; only warning: `calibre_postinstall` desktop integration.

## Not verified
Sign-in by a person through ingress, saving a book, upload, big uploads, a reading app over OPDS with covers.

## Rollback and leftovers
Partial HA backup "cwa 4.0.8.4 before 5.0.0"; `/share/calibre-automated-backup-2026-12-28` (816 MB); old
`/media/calibre-automated/config`. Delete the last two only after the user's checks and approval.
The SSH add-on was stopped again. The library files now belong to uid 911.

## Decisions
- `PUID`/`PGID`/`TZ` dropped: image default user 911; Supervisor overrides `TZ`.
- No `watchdog` URL: the image `HEALTHCHECK` (CWA and nginx) covers it.
- New dependency: none (`nginx-light` was already there).

## Other
- The `calibre_web_automated` row in `.claude/skills/addon-check/reference.md` still says `privileged` (outside the
  add-on folder, not changed).
- Upstream sources in `C:\temp\cwa\src5`; delete `C:\temp\cwa` when the task is done.

## Next
1. User checks sign-in, a save, an upload, OPDS.
2. Close ticket 358 on approval; delete the leftovers above and `C:\temp\cwa`.
