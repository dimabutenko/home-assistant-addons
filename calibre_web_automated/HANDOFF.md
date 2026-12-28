# Calibre-Web Automated add-on: handoff

## State (2026-12-28)
Add-on 5.0.0 (upstream `v5.0.0`) is committed on branch `calibre_web_automated/5.0.0` (from `main`), worktree
`E:\src\home-assistant-addons-cwa`; not pushed, not built, not run. Installed and published: `4.0.8.4`.
Ticket: Vikunja 358.

## Done
The user approved the design and migration steps; implemented: upstream supervisor (no s6, no cont-init), config in
`addon_config` (mounted at `/config`), library and ingest under `/media/calibre-automated` through `CWA_*_DIR`, CWA
bound to 127.0.0.1, own entrypoint that starts nginx, no `SYS_ADMIN`, AppArmor on, `backup: cold`,
`ingress_stream`, icons resized. Migration steps for the user: `DOCS.md`, "Upgrading from 4.0.8.x".

## Verified
`sh -n` of the entrypoint; version equals top CHANGELOG entry; icon 128x128, logo 250x100 (looked at); GitHub
latest release is still `v5.0.0` (2026-12-28). Design checked by reading upstream sources.

## Not verified
- Nothing built (no Docker on this PC) or run: nginx daemon mode from the entrypoint, healthcheck, ingress login and
  saving (Origin check), big uploads, OPDS covers (upstream #1833), first-start ownership pass under AppArmor.
- `addon-reviewer` was not run.
- SSH to the HA host refused the connection earlier: data size, free space and `app.db` were not read.

## addon-check (2026-12-28)
Passed: manifest keys, no options/schema, version and CHANGELOG, required files and image sizes, LF endings,
`sh -n`, `COPY` path, base tag `v5.0.0` on Docker Hub with arm64, privileges reduced, `build.yml` covers the folder.
`nginx-light` is not version-pinned (as before). The add-on has no tests. No upstream 5.0.x exists.

## Decisions
- `PUID`/`PGID`/`TZ` dropped: image default user 911; Supervisor overrides `TZ`.
- No `watchdog` URL: the image `HEALTHCHECK` (CWA and nginx) covers it.
- New dependency: none (`nginx-light` was already there).

## Pending approvals
No push. A push to `main` touching this folder (this file too) builds and publishes the image.
Before a push the user must turn off automatic updates of the add-on.

## Other
- The `calibre_web_automated` row in `.claude/skills/addon-check/reference.md` still says `privileged` (outside the
  add-on folder, not changed).
- Upstream sources in `C:\temp\cwa\src5`; delete `C:\temp\cwa` when the task is done.

## Next
1. Optionally `addon-reviewer`.
2. Ask to push both commits together to `main`.
3. User migrates per `DOCS.md`; check log, ingress login, a save, an upload, OPDS on 18084.
4. Update ticket 358.
