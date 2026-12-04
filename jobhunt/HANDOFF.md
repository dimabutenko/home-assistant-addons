# JobHunt add-on - handoff

## Active task
02 Add-on skeleton, install and smoke check: IN_PROGRESS. Files written and checked locally; not committed, not
pushed, not installed.

## Done
- `config.yaml` (version 0.1.0, image `ghcr.io/dimabutenko/jobhunt`, aarch64 + amd64, ingress 8080, no ports, no extra
  privileges, watchdog `/health/live`, `JobHunt__HomeAssistant__Enabled=true`), `README.md`, `CHANGELOG.md`,
  `icon.png` 128x128, `logo.png` 250x100 (drawn with Pillow).
- `addon-check` run by hand (see task 02, Progress). Image 0.1.0 pulls anonymously with amd64 and arm64.

## Decisions
- No Dockerfile and no CI workflow here: the image is built and published by the core repository
  (`dimabutenko/job-hunt`, `.github/workflows/publish-image.yml`, `v*` tag). The add-on `version` equals the image tag.
- `url` points to this folder, not to the core repository (private).
- No setup code in Home Assistant mode: the first Home Assistant administrator who opens the panel becomes the admin
  (core ADR 000005). Task 02 spec updated accordingly.
- The image starts as root, chowns `/data` to uid 1654 and switches with `setpriv`; default AppArmor profile, no
  `apparmor: false`. If the Supervisor's profile blocks `chown`/`setpriv`, that is a core change, not an add-on one.

## Open
- `.claude/skills/addon-check/reference.md` (repo root, outside this folder) has no `jobhunt` row; add it when the
  owner allows touching it (it already has unrelated uncommitted changes).
- Commit and push wait for the owner. Install on Home Assistant is done by the owner.

## Next
After the owner pushes and installs: read add-on state and log (`896c87a1_jobhunt`) read-only, check the log for the
Home Assistant mode start-up line and no `/data`/AppArmor error, the panel for the admin, then for a non-admin user;
record the result in task 02 and set it DONE. Then the stage 1 UAT in the core repository.
