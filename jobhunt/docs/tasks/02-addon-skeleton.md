# 02 - Add-on skeleton, install and smoke check

## Goal
A `jobhunt` add-on that runs `ghcr.io/dimabutenko/jobhunt:<version>` (published by the core repository's workflow) as an
ingress panel for all Home Assistant users, so the owner can run the stage 1 UAT on it.

## Scope
- `config.yaml`: name, slug `jobhunt`, `url` to the core repository, `image: ghcr.io/dimabutenko/jobhunt`,
  `version` = the image tag, `arch: [aarch64, amd64]`, `init: false`, `startup: application`, `boot: auto`,
  `ingress: true`, `ingress_port: 8080`, `panel_admin: false`, `panel_icon: mdi:briefcase-search`,
  `panel_title: JobHunt`, `watchdog: "http://[HOST]:[PORT:8080]/health/live"`, `environment: { JobHunt__HomeAssistant__Enabled: "true" }`, no `ports`, no extra privileges.
- `README.md` (what it is, first run: the first Home Assistant administrator who opens the panel becomes the admin,
  there is no setup code in Home Assistant mode; second user waits for the admin, no published port on purpose,
  backup = the add-on backup of `/data`), `CHANGELOG.md`, `icon.png`, `logo.png`.
- `url` points to this add-on folder: the core repository is private, so a link to it would not open for others.
- No Dockerfile: the image is prebuilt (rule: `image:` key).

## Constraints
- Repository rules in `../../CLAUDE.md` and `.claude/rules/addon-manifest.md`; touch only `jobhunt/`.
- Installing the add-on on Home Assistant is done by the owner.

## Verification
- `addon-check` skill passes for `jobhunt`.
- After the owner installs it: add-on state `started`, log shows the Home Assistant mode start-up line and the app running as uid 1654 (no `/data`
  permission or AppArmor error), ingress panel opens for the admin
  and for a non-admin Home Assistant user (read-only checks through the Supervisor API).

## Definition of Done
- Files committed (push on the owner's command); the owner can install from the repository and the UAT can start.

## Progress (2026-12-05)
- Owner's instance: Home Assistant OS 18.5 on aarch64, Core 2026.12.0, Supervisor 2026.12.0 (read through the
  Home Assistant connector; newer than the Supervisor code cited in task 01). The add-on slug will be
  `896c87a1_jobhunt` (the repository prefix of the other add-ons).
- Written: `config.yaml`, `icon.png` (128x128), `logo.png` (250x100). `README.md`, `CHANGELOG.md`, `HANDOFF.md`.
- `ghcr.io/dimabutenko/jobhunt:0.1.0` pulls anonymously; manifest lists linux/amd64 and linux/arm64.
- `addon-check` by hand: required keys present, slug = folder; no `options`/`schema` (none needed); CHANGELOG top
  `0.1.0` = version; no Dockerfile by design (prebuilt `image:`); no privileges requested; CI lives in the core
  repository (`publish-image.yml`), not here; no add-on tests. Not done: `reference.md` row (outside `jobhunt/`).
- Next: commit and push (owner), install (owner), then the read-only checks under Verification.
## Install (2026-12-05)
- Owner installed and started 0.1.0 at 00:55. Supervisor log: data folder created, image `0.1.0` pulled (arm64),
  container started; state `started`; no exit or watchdog restart afterwards (an entrypoint failure on `/data`
  ownership or `setpriv` would have stopped it). The add-on's own log could not be read here: the Home Assistant
  connector's log sources did not list the new add-on yet, and SSH was not available in this session.
- Add-on log (pasted by the owner, 00:55:44 to 01:00:21): data directory `/data`, migrations applied, the line
  "Home Assistant mode: users sign in through Home Assistant ingress", no permission, AppArmor or startup error
  (the entrypoint ran: the app wrote the database and the key ring to the root-owned `/data`). Watchdog
  `/health/live` answers 200 every 30 s. The admin opened the panel through ingress: `/api/me` 401, `POST
  /api/auth/home-assistant` 200, "linked ... with role Admin (enabled: true)", then `/api/me` 200, settings saved
  (language switched to Russian), `/api/admin/users` 200. No "forged header" warning, so the Supervisor address is
  trusted. Expected warnings only: Data Protection "no XML encryptor" (key ring protected by the `/data` permissions,
  core ADR 000003) and the known `AddScoring` non-transactional pragma.
- Non-admin Home Assistant user: added and enabled by the admin, confirmed by the owner (2026-12-05); the add-on log
  for that step was not read here.
